// init_db.js - 完整的数据库初始化脚本
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

console.log(`
===================================================
  信管班级树洞留言系统 - 数据库初始化 v3.0
===================================================
`);

// 删除旧的数据库文件（如果有）
const dbPath = path.join(__dirname, 'my_database.db');
if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
    console.log('🗑️  已删除旧数据库文件');
}

// 创建新的数据库连接
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('❌ 创建数据库失败:', err.message);
        process.exit(1);
    }
    console.log('✅ 数据库创建成功');
});

// 启用外键约束
db.run('PRAGMA foreign_keys = ON');

// 创建表结构
db.serialize(() => {
    console.log('\n📊 创建数据库表结构...');
    
    // 1. 用户表（学生信息）
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id VARCHAR(20) UNIQUE NOT NULL,
        name VARCHAR(50) NOT NULL,
        class_name VARCHAR(50) DEFAULT '信管专业',
        avatar_color VARCHAR(7) DEFAULT '#4361ee',
        login_count INTEGER DEFAULT 0,
        last_login DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, (err) => {
        if (err) console.error('❌ 创建users表失败:', err.message);
        else console.log('✅ users表创建成功');
    });
    
    // 2. 留言表
    db.run(`CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        content TEXT NOT NULL,
        author_name VARCHAR(50) DEFAULT '匿名用户',
        author_type VARCHAR(20) DEFAULT 'anonymous',
        mood VARCHAR(20) DEFAULT 'neutral',
        likes INTEGER DEFAULT 0,
        views INTEGER DEFAULT 0,
        ip_address VARCHAR(45),
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )`, (err) => {
        if (err) console.error('❌ 创建messages表失败:', err.message);
        else console.log('✅ messages表创建成功');
    });
    
    // 3. 点赞表
    db.run(`CREATE TABLE IF NOT EXISTS likes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        message_id INTEGER NOT NULL,
        user_id INTEGER,
        ip_address VARCHAR(45),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(message_id, user_id, ip_address),
        FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
    )`, (err) => {
        if (err) console.error('❌ 创建likes表失败:', err.message);
        else console.log('✅ likes表创建成功');
    });
    
    // 4. 通知表
    db.run(`CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type VARCHAR(20) NOT NULL,
        title VARCHAR(100),
        content TEXT NOT NULL,
        icon VARCHAR(50) DEFAULT 'fas fa-bell',
        is_read BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, (err) => {
        if (err) console.error('❌ 创建notifications表失败:', err.message);
        else console.log('✅ notifications表创建成功');
    });
    
    // 5. 在线用户表
    db.run(`CREATE TABLE IF NOT EXISTS online_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id VARCHAR(100) UNIQUE NOT NULL,
        student_id VARCHAR(20),
        ip_address VARCHAR(45),
        user_agent TEXT,
        last_active DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, (err) => {
        if (err) console.error('❌ 创建online_users表失败:', err.message);
        else console.log('✅ online_users表创建成功');
    });
    
    // 6. 活跃度统计表
    db.run(`CREATE TABLE IF NOT EXISTS activity_stats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date DATE UNIQUE NOT NULL,
        message_count INTEGER DEFAULT 0,
        like_count INTEGER DEFAULT 0,
        user_count INTEGER DEFAULT 0,
        peak_online INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, (err) => {
        if (err) console.error('❌ 创建activity_stats表失败:', err.message);
        else console.log('✅ activity_stats表创建成功');
    });
});

// 插入示例数据
setTimeout(() => {
    console.log('\n📝 插入示例数据...');
    
    // 插入用户数据
    const users = [
        { student_id: '20230001', name: '张三', class_name: '信管2023-1班', avatar_color: '#4361ee' },
        { student_id: '20230002', name: '李四', class_name: '信管2023-1班', avatar_color: '#3a0ca3' },
        { student_id: '20230003', name: '王五', class_name: '信管2023-2班', avatar_color: '#7209b7' },
        { student_id: '20230004', name: '赵六', class_name: '信管2023-2班', avatar_color: '#f72585' },
        { student_id: '20230005', name: '钱七', class_name: '信管2023-3班', avatar_color: '#4cc9f0' },
        { student_id: '20230006', name: '孙八', class_name: '信管2023-3班', avatar_color: '#4895ef' }
    ];
    
    const userStmt = db.prepare('INSERT INTO users (student_id, name, class_name, avatar_color) VALUES (?, ?, ?, ?)');
    users.forEach(user => {
        userStmt.run(user.student_id, user.name, user.class_name, user.avatar_color, (err) => {
            if (!err) console.log(`✅ 添加用户: ${user.name} (${user.student_id})`);
        });
    });
    userStmt.finalize();
    
    // 插入留言数据
    setTimeout(() => {
        const messages = [
            { content: '🎉 欢迎来到信管班级树洞！在这里你可以畅所欲言，分享你的想法和心情～', author_name: '系统管理员', author_type: 'admin', mood: 'happy', likes: 15, views: 120 },
            { content: '今天校园里的樱花开了，特别漂亮！有没有同学一起去看？', author_name: '匿名用户', author_type: 'anonymous', mood: 'happy', likes: 8, views: 85 },
            { content: '有人知道Web开发课程的期末作业要求吗？想组队一起完成。', author_name: '学习委员', author_type: 'nickname', mood: 'thinking', likes: 12, views: 95 },
            { content: '最近学习压力有点大，有没有缓解压力的好方法？', author_name: '匿名用户', author_type: 'anonymous', mood: 'sad', likes: 6, views: 67 },
            { content: '食堂新开的麻辣烫窗口味道不错，推荐给大家！', author_name: '美食家', author_type: 'nickname', mood: 'happy', likes: 10, views: 78 }
        ];
        
        const messageStmt = db.prepare('INSERT INTO messages (content, author_name, author_type, mood, likes, views) VALUES (?, ?, ?, ?, ?, ?)');
        messages.forEach((msg, i) => {
            // 模拟不同的创建时间
            const date = new Date();
            date.setDate(date.getDate() - i);
            messageStmt.run(msg.content, msg.author_name, msg.author_type, msg.mood, msg.likes, msg.views, (err) => {
                if (!err) console.log(`✅ 添加留言: ${msg.content.substring(0, 30)}...`);
            });
        });
        messageStmt.finalize();
        
        // 插入系统通知
        setTimeout(() => {
            const notifications = [
                { type: 'system', title: '欢迎使用', content: '欢迎来到信管班级树洞留言系统！', icon: 'fas fa-info-circle' },
                { type: 'update', title: '系统更新', content: '系统已升级到v3.0版本，新增实时在线统计功能', icon: 'fas fa-sync-alt' },
                { type: 'tip', title: '使用提示', content: '点击右上角通知按钮可以查看最新动态', icon: 'fas fa-lightbulb' }
            ];
            
            const notifyStmt = db.prepare('INSERT INTO notifications (type, title, content, icon) VALUES (?, ?, ?, ?)');
            notifications.forEach(notify => {
                notifyStmt.run(notify.type, notify.title, notify.content, notify.icon);
            });
            notifyStmt.finalize();
            
            // 显示统计信息
            setTimeout(() => {
                console.log('\n📊 数据库统计信息:');
                db.get('SELECT COUNT(*) as count FROM users', (err, row) => {
                    console.log(`   用户数量: ${row.count} 人`);
                });
                db.get('SELECT COUNT(*) as count FROM messages', (err, row) => {
                    console.log(`   留言数量: ${row.count} 条`);
                });
                db.get('SELECT SUM(likes) as total FROM messages', (err, row) => {
                    console.log(`   总点赞数: ${row.total || 0} 次`);
                });
                
                // 显示示例用户信息
                console.log('\n👥 示例用户账号:');
                db.all('SELECT student_id, name, class_name FROM users LIMIT 3', (err, rows) => {
                    rows.forEach(user => {
                        console.log(`   ${user.student_id} - ${user.name} (${user.class_name})`);
                    });
                    console.log(`\n💡 访问方式: http://localhost:3000/student/${rows[0].student_id}`);
                });
                
                // 关闭数据库
                setTimeout(() => {
                    db.close((err) => {
                        if (err) {
                            console.error('❌ 关闭数据库失败:', err.message);
                        } else {
                            console.log('\n🎉 数据库初始化完成！');
                            console.log('===================================================');
                            console.log('🚀 启动命令: npm start');
                            console.log('🌐 访问地址: http://localhost:3000');
                            console.log('📚 示例学号: 20230001, 20230002, 20230003');
                            console.log('===================================================');
                        }
                    });
                }, 1000);
            }, 500);
        }, 500);
    }, 500);
}, 1000);