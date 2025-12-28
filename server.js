// server.js - 高性能服务器
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();

// 配置
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

// 创建应用
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, 
    perMessageDeflate: {
        zlibDeflateOptions: {
            chunkSize: 1024,
            memLevel: 7,
            level: 3
        },
        zlibInflateOptions: {
            chunkSize: 10 * 1024
        },
        clientNoContextTakeover: true,
        serverNoContextTakeover: true,
        serverMaxWindowBits: 10,
        concurrencyLimit: 10,
        threshold: 1024
    }
});

// 数据库连接
const db = new sqlite3.Database(path.join(__dirname, 'my_database.db'), sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
    if (err) {
        console.error('❌ 数据库连接失败:', err.message);
        process.exit(1);
    }
    console.log('✅ 数据库连接成功');
    db.run('PRAGMA journal_mode = WAL');
    db.run('PRAGMA synchronous = NORMAL');
    db.run('PRAGMA cache_size = -2000');
});

// 中间件
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 静态文件服务（缓存优化）
app.use(express.static(path.join(__dirname), {
    maxAge: '1d',
    setHeaders: (res, filepath) => {
        if (path.extname(filepath) === '.html') {
            res.setHeader('Cache-Control', 'public, max-age=0');
        } else if (path.extname(filepath) === '.css') {
            res.setHeader('Cache-Control', 'public, max-age=86400');
        } else if (path.extname(filepath) === '.js') {
            res.setHeader('Cache-Control', 'public, max-age=86400');
        }
    }
}));

// 内存缓存
const cache = {
    messages: { data: null, timestamp: 0, ttl: 5000 },
    stats: { data: null, timestamp: 0, ttl: 10000 },
    onlineCount: 0
};

// 在线用户管理
const onlineUsers = new Map();

// WebSocket服务器
wss.on('connection', (ws, req) => {
    const sessionId = generateSessionId();
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'] || '';
    
    onlineUsers.set(sessionId, {
        ws,
        ip,
        userAgent,
        studentId: null,
        connectTime: Date.now(),
        lastActivity: Date.now()
    });
    
    updateOnlineCount();
    
    // 发送欢迎消息
    ws.send(JSON.stringify({
        type: 'connected',
        sessionId,
        onlineCount: cache.onlineCount,
        timestamp: Date.now()
    }));
    
    // 心跳检测
    const heartbeat = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.ping();
        }
    }, 30000);
    
    ws.on('message', async (data) => {
        try {
            const message = JSON.parse(data);
            const user = onlineUsers.get(sessionId);
            if (user) user.lastActivity = Date.now();
            
            switch (message.type) {
                case 'auth':
                    handleAuth(ws, sessionId, message);
                    break;
                case 'new_message':
                    await handleNewMessage(ws, message.data, ip);
                    break;
                case 'like_message':
                    await handleLikeMessage(message.messageId, ip);
                    break;
                case 'delete_message':
                    await handleDeleteMessage(message.messageId);
                    break;
                case 'get_messages':
                    sendMessages(ws, message.filter);
                    break;
                case 'get_stats':
                    sendStats(ws);
                    break;
            }
        } catch (error) {
            console.error('WebSocket消息处理错误:', error);
        }
    });
    
    ws.on('close', () => {
        clearInterval(heartbeat);
        onlineUsers.delete(sessionId);
        updateOnlineCount();
    });
    
    ws.on('error', (error) => {
        console.error('WebSocket错误:', error);
        clearInterval(heartbeat);
        onlineUsers.delete(sessionId);
        updateOnlineCount();
    });
});

// WebSocket处理函数
async function handleAuth(ws, sessionId, message) {
    const user = onlineUsers.get(sessionId);
    if (user && message.studentId) {
        user.studentId = message.studentId;
        
        // 更新用户登录信息
        db.get('SELECT id, name, student_id, class_name FROM users WHERE student_id = ?', [message.studentId], (err, row) => {
            if (!err && row) {
                db.run('UPDATE users SET login_count = login_count + 1, last_login = CURRENT_TIMESTAMP WHERE id = ?', [row.id]);
                ws.send(JSON.stringify({
                    type: 'auth_success',
                    user: {
                        id: row.id,
                        name: row.name,
                        student_id: row.student_id,
                        class_name: row.class_name
                    }
                }));
            }
        });
    }
}

async function handleNewMessage(ws, data, ip) {
    try {
        const { content, author, author_type, mood } = data;
        
        if (!content || content.trim().length === 0) {
            ws.send(JSON.stringify({ type: 'error', message: '留言内容不能为空' }));
            return;
        }
        
        if (content.length > 500) {
            ws.send(JSON.stringify({ type: 'error', message: '留言内容不能超过500字' }));
            return;
        }
        
        db.run(
            'INSERT INTO messages (content, author_name, author_type, mood, ip_address) VALUES (?, ?, ?, ?, ?)',
            [content.trim(), author || '匿名用户', author_type || 'anonymous', mood || 'neutral', ip],
            function(err) {
                if (err) {
                    console.error('保存留言失败:', err);
                    ws.send(JSON.stringify({ type: 'error', message: '保存失败' }));
                } else {
                    // 清除缓存
                    cache.messages.data = null;
                    
                    // 获取新留言
                    db.get('SELECT * FROM messages WHERE id = ?', [this.lastID], (err, row) => {
                        if (!err && row) {
                            const newMessage = formatMessage(row);
                            
                            // 广播新留言
                            broadcast({
                                type: 'new_message',
                                message: newMessage
                            });
                            
                            // 发送确认
                            ws.send(JSON.stringify({
                                type: 'message_sent',
                                message: newMessage
                            }));
                        }
                    });
                }
            }
        );
    } catch (error) {
        console.error('处理新留言错误:', error);
        ws.send(JSON.stringify({ type: 'error', message: '服务器错误' }));
    }
}

async function handleLikeMessage(messageId, ip) {
    return new Promise((resolve) => {
        db.run(
            'INSERT OR IGNORE INTO likes (message_id, ip_address) VALUES (?, ?)',
            [messageId, ip],
            function(err) {
                if (!err && this.changes > 0) {
                    db.run('UPDATE messages SET likes = likes + 1 WHERE id = ?', [messageId], () => {
                        // 清除缓存
                        cache.messages.data = null;
                        
                        // 广播点赞
                        broadcast({
                            type: 'message_liked',
                            messageId: messageId
                        });
                        resolve();
                    });
                } else {
                    resolve();
                }
            }
        );
    });
}

async function handleDeleteMessage(messageId) {
    db.run('UPDATE messages SET is_active = 0 WHERE id = ?', [messageId], () => {
        cache.messages.data = null;
        broadcast({
            type: 'message_deleted',
            messageId: messageId
        });
    });
}

function sendMessages(ws, filter = 'all') {
    if (cache.messages.data && (Date.now() - cache.messages.timestamp) < cache.messages.ttl) {
        ws.send(JSON.stringify({
            type: 'messages',
            messages: cache.messages.data,
            fromCache: true
        }));
        return;
    }
    
    let query = 'SELECT * FROM messages WHERE is_active = 1';
    switch (filter) {
        case 'today':
            query += " AND DATE(created_at) = DATE('now')";
            break;
        case 'popular':
            query += ' ORDER BY likes DESC';
            break;
        case 'recent':
            query += " AND created_at >= DATETIME('now', '-1 day')";
            break;
    }
    
    if (!filter.includes('popular')) {
        query += ' ORDER BY created_at DESC';
    }
    
    query += ' LIMIT 100';
    
    db.all(query, [], (err, rows) => {
        if (!err) {
            const messages = rows.map(formatMessage);
            cache.messages = { data: messages, timestamp: Date.now(), ttl: 5000 };
            
            ws.send(JSON.stringify({
                type: 'messages',
                messages: messages,
                fromCache: false
            }));
        }
    });
}

function sendStats(ws) {
    if (cache.stats.data && (Date.now() - cache.stats.timestamp) < cache.stats.ttl) {
        ws.send(JSON.stringify({
            type: 'stats',
            stats: cache.stats.data,
            fromCache: true
        }));
        return;
    }
    
    Promise.all([
        new Promise(resolve => {
            db.get('SELECT COUNT(*) as total FROM messages WHERE is_active = 1', (err, row) => {
                resolve(row ? row.total : 0);
            });
        }),
        new Promise(resolve => {
            db.get("SELECT COUNT(*) as today FROM messages WHERE DATE(created_at) = DATE('now') AND is_active = 1", (err, row) => {
                resolve(row ? row.today : 0);
            });
        }),
        new Promise(resolve => {
            db.get('SELECT SUM(likes) as total FROM messages WHERE is_active = 1', (err, row) => {
                resolve(row ? row.total : 0);
            });
        }),
        new Promise(resolve => {
            db.get('SELECT COUNT(*) as users FROM users', (err, row) => {
                resolve(row ? row.users : 0);
            });
        })
    ]).then(results => {
        const stats = {
            totalMessages: results[0],
            todayMessages: results[1],
            totalLikes: results[2] || 0,
            totalUsers: results[3],
            onlineCount: cache.onlineCount,
            serverTime: new Date().toISOString()
        };
        
        cache.stats = { data: stats, timestamp: Date.now(), ttl: 10000 };
        
        ws.send(JSON.stringify({
            type: 'stats',
            stats: stats,
            fromCache: false
        }));
    });
}

// 工具函数
function generateSessionId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function updateOnlineCount() {
    cache.onlineCount = onlineUsers.size;
    broadcast({
        type: 'online_count',
        count: cache.onlineCount
    });
}

function broadcast(data) {
    const message = JSON.stringify(data);
    onlineUsers.forEach(user => {
        if (user.ws.readyState === WebSocket.OPEN) {
            user.ws.send(message);
        }
    });
}

function formatMessage(row) {
    return {
        id: row.id,
        author: row.author_name,
        authorIcon: getAuthorIcon(row.author_type),
        content: row.content,
        time: formatTime(new Date(row.created_at)),
        date: formatRelativeTime(new Date(row.created_at)),
        mood: row.mood,
        likes: row.likes || 0,
        views: row.views || 0,
        isActive: row.is_active === 1
    };
}

function getAuthorIcon(authorType) {
    const icons = {
        'anonymous': 'fas fa-user-secret',
        'admin': 'fas fa-user-shield',
        'nickname': 'fas fa-user',
        'student': 'fas fa-user-graduate'
    };
    return icons[authorType] || 'fas fa-user';
}

function formatTime(date) {
    return date.toLocaleTimeString('zh-CN', { 
        hour: '2-digit', 
        minute: '2-digit',
        hour12: false 
    });
}

function formatRelativeTime(date) {
    const now = new Date();
    const diff = now - date;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return `${minutes}分钟前`;
    if (hours < 24) return `${hours}小时前`;
    if (days < 7) return `${days}天前`;
    return date.toLocaleDateString('zh-CN');
}

// API路由

// 健康检查
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        online: cache.onlineCount
    });
});

// 获取留言列表
app.get('/api/messages', (req, res) => {
    const { page = 1, limit = 20, filter = 'all' } = req.query;
    const offset = (page - 1) * limit;
    
    let query = 'SELECT * FROM messages WHERE is_active = 1';
    let countQuery = 'SELECT COUNT(*) as total FROM messages WHERE is_active = 1';
    
    switch (filter) {
        case 'today':
            query += " AND DATE(created_at) = DATE('now')";
            countQuery += " AND DATE(created_at) = DATE('now')";
            break;
        case 'popular':
            query += ' ORDER BY likes DESC';
            break;
        case 'recent':
            query += " AND created_at >= DATETIME('now', '-7 days')";
            countQuery += " AND created_at >= DATETIME('now', '-7 days')";
            break;
    }
    
    if (!filter.includes('popular')) {
        query += ' ORDER BY created_at DESC';
    }
    
    query += ` LIMIT ? OFFSET ?`;
    
    Promise.all([
        new Promise(resolve => {
            db.all(query, [parseInt(limit), parseInt(offset)], (err, rows) => {
                resolve(err ? [] : rows.map(formatMessage));
            });
        }),
        new Promise(resolve => {
            db.get(countQuery, [], (err, row) => {
                resolve(err ? 0 : row.total);
            });
        })
    ]).then(([messages, total]) => {
        res.json({
            success: true,
            messages: messages,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: total,
                pages: Math.ceil(total / limit)
            }
        });
    });
});

// 发布新留言
app.post('/api/messages', express.json(), (req, res) => {
    const { content, author, author_type, mood } = req.body;
    const ip = req.ip;
    
    if (!content || content.trim().length === 0) {
        return res.status(400).json({ error: '留言内容不能为空' });
    }
    
    if (content.length > 500) {
        return res.status(400).json({ error: '留言内容不能超过500字' });
    }
    
    db.run(
        'INSERT INTO messages (content, author_name, author_type, mood, ip_address) VALUES (?, ?, ?, ?, ?)',
        [content.trim(), author || '匿名用户', author_type || 'anonymous', mood || 'neutral', ip],
        function(err) {
            if (err) {
                console.error('保存留言失败:', err);
                res.status(500).json({ error: '保存失败' });
            } else {
                // 清除缓存
                cache.messages.data = null;
                
                db.get('SELECT * FROM messages WHERE id = ?', [this.lastID], (err, row) => {
                    if (err) {
                        res.status(500).json({ error: '获取留言失败' });
                    } else {
                        res.json({
                            success: true,
                            message: '留言发布成功',
                            data: formatMessage(row)
                        });
                        
                        // 广播新留言
                        broadcast({
                            type: 'new_message',
                            message: formatMessage(row)
                        });
                    }
                });
            }
        }
    );
});

// 点赞留言
app.post('/api/messages/:id/like', (req, res) => {
    const messageId = req.params.id;
    const ip = req.ip;
    
    db.run(
        'INSERT OR IGNORE INTO likes (message_id, ip_address) VALUES (?, ?)',
        [messageId, ip],
        function(err) {
            if (err) {
                res.status(500).json({ error: '点赞失败' });
            } else if (this.changes > 0) {
                db.run('UPDATE messages SET likes = likes + 1 WHERE id = ?', [messageId], () => {
                    cache.messages.data = null;
                    res.json({ success: true, message: '点赞成功' });
                    
                    // 广播点赞
                    broadcast({
                        type: 'message_liked',
                        messageId: messageId
                    });
                });
            } else {
                res.json({ success: false, message: '已经点过赞了' });
            }
        }
    );
});

// 删除留言
app.delete('/api/messages/:id', (req, res) => {
    const messageId = req.params.id;
    
    db.run('UPDATE messages SET is_active = 0 WHERE id = ?', [messageId], function(err) {
        if (err) {
            res.status(500).json({ error: '删除失败' });
        } else {
            cache.messages.data = null;
            res.json({ success: true, message: '留言已删除' });
            
            // 广播删除
            broadcast({
                type: 'message_deleted',
                messageId: messageId
            });
        }
    });
});

// 获取用户信息
app.get('/api/users/:studentId', (req, res) => {
    const studentId = req.params.studentId;
    
    db.get('SELECT id, name, student_id, class_name, avatar_color, login_count FROM users WHERE student_id = ?', [studentId], (err, row) => {
        if (err || !row) {
            res.status(404).json({ error: '用户不存在' });
        } else {
            // 获取用户的留言统计
            db.get('SELECT COUNT(*) as messageCount, SUM(likes) as totalLikes FROM messages WHERE user_id = ? AND is_active = 1', [row.id], (err, stats) => {
                res.json({
                    success: true,
                    user: {
                        ...row,
                        messageCount: stats ? stats.messageCount : 0,
                        totalLikes: stats ? stats.totalLikes || 0 : 0
                    }
                });
            });
        }
    });
});

// 获取统计信息
app.get('/api/stats', (req, res) => {
    Promise.all([
        new Promise(resolve => {
            db.get('SELECT COUNT(*) as total FROM messages WHERE is_active = 1', (err, row) => {
                resolve(row ? row.total : 0);
            });
        }),
        new Promise(resolve => {
            db.get("SELECT COUNT(*) as today FROM messages WHERE DATE(created_at) = DATE('now') AND is_active = 1", (err, row) => {
                resolve(row ? row.today : 0);
            });
        }),
        new Promise(resolve => {
            db.get('SELECT SUM(likes) as total FROM messages WHERE is_active = 1', (err, row) => {
                resolve(row ? row.total : 0);
            });
        }),
        new Promise(resolve => {
            db.get('SELECT COUNT(*) as users FROM users', (err, row) => {
                resolve(row ? row.users : 0);
            });
        })
    ]).then(([totalMessages, todayMessages, totalLikes, totalUsers]) => {
        res.json({
            totalMessages,
            todayMessages,
            totalLikes: totalLikes || 0,
            totalUsers,
            onlineCount: cache.onlineCount,
            serverTime: new Date().toISOString()
        });
    });
});

// 学号访问路由 - 特殊页面
app.get('/student/:studentId', (req, res) => {
    const studentId = req.params.studentId;
    
    // 检查用户是否存在
    db.get('SELECT * FROM users WHERE student_id = ?', [studentId], (err, user) => {
        if (err || !user) {
            // 用户不存在，重定向到首页
            res.redirect('/');
        } else {
            // 用户存在，返回个性化页面
            res.sendFile(path.join(__dirname, 'index.html'));
        }
    });
});

// 默认路由
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// 启动服务器
server.listen(PORT, HOST, () => {
    const network = require('os').networkInterfaces();
    let localIP = 'localhost';
    
    Object.keys(network).forEach(iface => {
        network[iface].forEach(addr => {
            if (addr.family === 'IPv4' && !addr.internal && !addr.address.startsWith('169.254')) {
                localIP = addr.address;
            }
        });
    });
    
    console.log(`
===================================================
🌲 信管班级树洞留言系统 v3.0
===================================================

✅ 服务器启动成功！

📡 服务器信息:
   地址: ${HOST}
   端口: ${PORT}
   模式: ${process.env.NODE_ENV || 'production'}

🌐 访问方式:
   1. 本地访问: http://localhost:${PORT}
   2. 局域网访问: http://${localIP}:${PORT}
   3. 学号访问: http://${localIP}:${PORT}/student/20230001

💻 系统状态:
   - WebSocket: ✅ 实时通信已启用
   - 数据库: ✅ SQLite已连接
   - 缓存: ✅ 内存缓存已启用
   - 在线用户: ${cache.onlineCount} 人

🚀 快速开始:
   1. 访问 http://localhost:${PORT}
   2. 输入留言内容
   3. 选择心情和身份
   4. 点击发布

📱 支持功能:
   - 匿名/昵称留言
   - 实时在线统计
   - 留言点赞互动
   - 多设备响应式
   - 学号个性化访问

===================================================
系统运行中... (按 Ctrl+C 停止)
    `);
});

// 清理不活跃连接
setInterval(() => {
    const now = Date.now();
    onlineUsers.forEach((user, sessionId) => {
        if (now - user.lastActivity > 300000) { // 5分钟无活动
            user.ws.close();
            onlineUsers.delete(sessionId);
        }
    });
    updateOnlineCount();
}, 60000);

// 优雅关闭
process.on('SIGINT', () => {
    console.log('\n正在关闭服务器...');
    
    // 关闭WebSocket连接
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.close();
        }
    });
    
    // 关闭数据库
    db.close((err) => {
        if (err) console.error('关闭数据库错误:', err);
        process.exit(0);
    });
});