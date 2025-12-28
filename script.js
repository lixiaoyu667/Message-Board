/*
 * 信管班级树洞留言系统 - 前端脚本 v3.0
 * 优化加载速度，修复数据匹配问题
 */

// 全局状态
const AppState = {
    messages: [],
    notifications: [],
    onlineCount: 0,
    stats: {
        totalMessages: 0,
        todayMessages: 0,
        totalLikes: 0,
        totalUsers: 0
    },
    currentStudentId: null,
    currentFilter: 'all',
    autoRefresh: true,
    ws: null,
    isConnected: false,
    lastUpdate: Date.now()
};

// DOM缓存
const DOM = {
    newMessageInput: null,
    sendMessageBtn: null,
    messagesContainer: null,
    charCount: null,
    notificationsList: null,
    notificationBadge: null,
    onlineCount: null,
    totalMessagesCount: null,
    todayMessagesCount: null,
    totalLikesCount: null
};

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    initializeDOM();
    checkStudentIdFromURL();
    loadInitialData();
    setupEventListeners();
    connectWebSocket();
    startAutoRefresh();
    showWelcome();
});

// 初始化DOM元素
function initializeDOM() {
    DOM.newMessageInput = document.getElementById('newMessageInput');
    DOM.sendMessageBtn = document.getElementById('sendMessageBtn');
    DOM.messagesContainer = document.getElementById('messagesContainer');
    DOM.charCount = document.getElementById('charCount');
    DOM.notificationsList = document.getElementById('notificationsList');
    DOM.notificationBadge = document.getElementById('notificationBadge');
    DOM.onlineCount = document.getElementById('onlineCount');
    DOM.totalMessagesCount = document.getElementById('totalMessagesCount');
    DOM.todayMessagesCount = document.getElementById('todayMessagesCount');
    DOM.totalLikesCount = document.getElementById('totalLikesCount');
    
    // 显示加载状态
    showLoading();
}

// 从URL检查学号
function checkStudentIdFromURL() {
    const path = window.location.pathname;
    const match = path.match(/\/student\/(\d+)/);
    
    if (match && match[1]) {
        AppState.currentStudentId = match[1];
        updatePageTitle();
        showStudentWelcome();
    }
}

// 更新页面标题
function updatePageTitle() {
    if (AppState.currentStudentId) {
        document.title = `信管班级树洞 - ${AppState.currentStudentId}`;
        const titleElement = document.querySelector('.navbar-brand div');
        if (titleElement) {
            titleElement.innerHTML = `信管班级树洞<br><small class="fw-light opacity-75">欢迎 ${AppState.currentStudentId} 同学</small>`;
        }
    }
}

// 显示学生欢迎信息
function showStudentWelcome() {
    if (!AppState.currentStudentId) return;
    
    // 获取用户信息
    fetch(`/api/users/${AppState.currentStudentId}`)
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                const welcomeMsg = `👋 欢迎 ${data.user.name} 同学（${data.user.class_name}）`;
                showToast(welcomeMsg, 'info', 5000);
                
                // 在页面上显示用户信息
                const userInfoEl = document.createElement('div');
                userInfoEl.className = 'student-info-badge';
                userInfoEl.innerHTML = `
                    <div class="d-flex align-items-center">
                        <div class="avatar-circle me-2" style="background-color: ${data.user.avatar_color || '#4361ee'}">
                            ${data.user.name.charAt(0)}
                        </div>
                        <div>
                            <div class="fw-bold">${data.user.name}</div>
                            <div class="small text-muted">${data.user.class_name}</div>
                        </div>
                    </div>
                `;
                
                // 插入到导航栏
                const navbar = document.querySelector('.navbar-nav');
                if (navbar) {
                    const li = document.createElement('li');
                    li.className = 'nav-item';
                    li.appendChild(userInfoEl);
                    navbar.insertBefore(li, navbar.firstChild);
                }
            }
        })
        .catch(() => {
            // 用户不存在或API错误，忽略
        });
}

// 加载初始数据
async function loadInitialData() {
    try {
        // 并行加载数据和统计
        const [messagesRes, statsRes] = await Promise.all([
            fetch('/api/messages?limit=20'),
            fetch('/api/stats')
        ]);
        
        if (messagesRes.ok) {
            const data = await messagesRes.json();
            if (data.success) {
                AppState.messages = data.messages;
                renderMessages();
            }
        }
        
        if (statsRes.ok) {
            const stats = await statsRes.json();
            AppState.stats = stats;
            updateStatsDisplay();
        }
        
        hideLoading();
    } catch (error) {
        console.error('加载数据失败:', error);
        showError('数据加载失败，请刷新页面');
    }
}

// 显示加载状态
function showLoading() {
    if (DOM.messagesContainer) {
        DOM.messagesContainer.innerHTML = `
            <div class="text-center py-5">
                <div class="spinner-border text-primary" style="width: 3rem; height: 3rem;">
                    <span class="visually-hidden">加载中...</span>
                </div>
                <p class="mt-3 text-muted">正在加载留言数据...</p>
            </div>
        `;
    }
}

// 隐藏加载状态
function hideLoading() {
    const loading = document.querySelector('#loadingMessages');
    if (loading) loading.remove();
}

// 设置事件监听器
function setupEventListeners() {
    // 发送留言
    if (DOM.sendMessageBtn) {
        DOM.sendMessageBtn.addEventListener('click', sendMessage);
    }
    
    // 字数统计
    if (DOM.newMessageInput) {
        DOM.newMessageInput.addEventListener('input', updateCharCount);
    }
    
    // 按Enter发送（Ctrl+Enter）
    if (DOM.newMessageInput) {
        DOM.newMessageInput.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'Enter') {
                sendMessage();
            }
        });
    }
    
    // 心情选择
    document.querySelectorAll('.mood-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
        });
    });
    
    // 身份选择
    document.querySelectorAll('input[name="authorType"]').forEach(radio => {
        radio.addEventListener('change', function() {
            const nicknameField = document.getElementById('nicknameField');
            if (this.id === 'nickname') {
                nicknameField.style.display = 'block';
                nicknameField.querySelector('input').focus();
            } else {
                nicknameField.style.display = 'none';
            }
        });
    });
    
    // 清空表单
    const clearBtn = document.getElementById('clearFormBtn');
    if (clearBtn) {
        clearBtn.addEventListener('click', clearForm);
    }
    
    // 刷新留言
    const refreshBtn = document.getElementById('refreshMessagesBtn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', refreshMessages);
    }
    
    // 自动刷新切换
    const autoRefreshToggle = document.getElementById('autoRefreshToggle');
    if (autoRefreshToggle) {
        autoRefreshToggle.addEventListener('click', toggleAutoRefresh);
    }
    
    // 筛选留言
    document.querySelectorAll('[data-filter]').forEach(btn => {
        btn.addEventListener('click', function(e) {
            e.preventDefault();
            AppState.currentFilter = this.dataset.filter;
            renderMessages();
            
            // 更新按钮状态
            document.querySelectorAll('[data-filter]').forEach(b => {
                b.classList.remove('active');
            });
            this.classList.add('active');
        });
    });
    
    // 快捷操作
    const viewAllBtn = document.getElementById('viewAllBtn');
    if (viewAllBtn) {
        viewAllBtn.addEventListener('click', () => {
            AppState.currentFilter = 'all';
            renderMessages();
            showToast('显示全部留言', 'info');
        });
    }
    
    const postNewBtn = document.getElementById('postNewBtn');
    if (postNewBtn) {
        postNewBtn.addEventListener('click', () => {
            DOM.newMessageInput.focus();
            showToast('开始输入留言吧', 'info');
        });
    }
    
    // 通知相关
    const clearNotificationsBtn = document.getElementById('clearNotificationsBtn');
    if (clearNotificationsBtn) {
        clearNotificationsBtn.addEventListener('click', clearNotifications);
    }
    
    const notificationsBtn = document.getElementById('notificationsBtn');
    if (notificationsBtn) {
        notificationsBtn.addEventListener('click', markNotificationsAsRead);
    }
}

// 连接WebSocket
function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    AppState.ws = new WebSocket(wsUrl);
    
    AppState.ws.onopen = () => {
        console.log('WebSocket连接已建立');
        AppState.isConnected = true;
        
        // 发送认证信息（如果有学号）
        if (AppState.currentStudentId) {
            AppState.ws.send(JSON.stringify({
                type: 'auth',
                studentId: AppState.currentStudentId
            }));
        }
        
        // 请求初始数据
        AppState.ws.send(JSON.stringify({
            type: 'get_messages',
            filter: AppState.currentFilter
        }));
        
        AppState.ws.send(JSON.stringify({
            type: 'get_stats'
        }));
        
        showToast('实时连接已建立', 'success');
    };
    
    AppState.ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            handleWebSocketMessage(data);
        } catch (error) {
            console.error('WebSocket消息解析错误:', error);
        }
    };
    
    AppState.ws.onclose = () => {
        console.log('WebSocket连接已关闭');
        AppState.isConnected = false;
        
        // 尝试重新连接
        setTimeout(() => {
            if (!AppState.isConnected) {
                console.log('尝试重新连接WebSocket...');
                connectWebSocket();
            }
        }, 3000);
    };
    
    AppState.ws.onerror = (error) => {
        console.error('WebSocket错误:', error);
    };
}

// 处理WebSocket消息
function handleWebSocketMessage(data) {
    switch (data.type) {
        case 'connected':
            console.log('WebSocket连接成功，会话ID:', data.sessionId);
            break;
            
        case 'messages':
            if (data.messages && Array.isArray(data.messages)) {
                AppState.messages = data.messages;
                renderMessages();
            }
            break;
            
        case 'new_message':
            if (data.message) {
                // 添加到消息列表开头
                AppState.messages.unshift(data.message);
                renderMessages();
                
                // 显示通知
                addNotification({
                    type: 'new_message',
                    icon: 'fas fa-comment text-success',
                    title: '新留言',
                    content: `${data.message.author} 发布了新留言`,
                    time: '刚刚'
                });
                
                // 播放声音（可选）
                playNotificationSound();
            }
            break;
            
        case 'message_sent':
            showToast('留言发布成功！', 'success');
            clearForm();
            break;
            
        case 'message_liked':
            // 更新点赞数
            const message = AppState.messages.find(m => m.id === data.messageId);
            if (message) {
                message.likes++;
                updateMessageDisplay(data.messageId);
            }
            break;
            
        case 'message_deleted':
            // 从列表中移除
            AppState.messages = AppState.messages.filter(m => m.id !== data.messageId);
            renderMessages();
            break;
            
        case 'online_count':
            AppState.onlineCount = data.count;
            updateOnlineCountDisplay();
            break;
            
        case 'stats':
            if (data.stats) {
                AppState.stats = data.stats;
                updateStatsDisplay();
            }
            break;
            
        case 'auth_success':
            console.log('用户认证成功:', data.user);
            break;
            
        case 'error':
            showToast(data.message || '操作失败', 'error');
            break;
    }
}

// 发送留言
async function sendMessage() {
    if (!DOM.newMessageInput) return;
    
    const content = DOM.newMessageInput.value.trim();
    
    // 验证
    if (!content) {
        showToast('请输入留言内容', 'warning');
        DOM.newMessageInput.focus();
        return;
    }
    
    if (content.length > 500) {
        showToast('留言内容不能超过500字', 'warning');
        return;
    }
    
    // 获取作者信息
    let author = '匿名用户';
    let author_type = 'anonymous';
    const nicknameInput = document.querySelector('#nicknameField input');
    
    // 如果有学号，优先使用学号
    if (AppState.currentStudentId) {
        author = AppState.currentStudentId;
        author_type = 'student';
    } else if (document.getElementById('nickname')?.checked && nicknameInput?.value.trim()) {
        author = nicknameInput.value.trim();
        author_type = 'nickname';
    }
    
    // 获取心情
    const activeMoodBtn = document.querySelector('.mood-btn.active');
    const mood = activeMoodBtn ? activeMoodBtn.dataset.mood : 'neutral';
    
    // 禁用发送按钮防止重复点击
    const originalText = DOM.sendMessageBtn.innerHTML;
    DOM.sendMessageBtn.disabled = true;
    DOM.sendMessageBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>发送中';
    
    try {
        // 使用WebSocket发送
        if (AppState.ws && AppState.ws.readyState === WebSocket.OPEN) {
            AppState.ws.send(JSON.stringify({
                type: 'new_message',
                data: {
                    content: content,
                    author: author,
                    author_type: author_type,
                    mood: mood
                }
            }));
        } else {
            // WebSocket不可用，使用HTTP API
            const response = await fetch('/api/messages', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    content: content,
                    author: author,
                    author_type: author_type,
                    mood: mood
                })
            });
            
            if (response.ok) {
                const result = await response.json();
                if (result.success) {
                    // 添加到消息列表
                    AppState.messages.unshift(result.data);
                    renderMessages();
                    showToast('留言发布成功！', 'success');
                    clearForm();
                    
                    // 添加通知
                    addNotification({
                        type: 'new_message',
                        icon: 'fas fa-comment text-success',
                        title: '留言已发布',
                        content: `你的留言已成功发布`,
                        time: '刚刚'
                    });
                }
            } else {
                const error = await response.json();
                showToast(error.error || '发布失败', 'error');
            }
        }
    } catch (error) {
        console.error('发送留言失败:', error);
        showToast('网络错误，请稍后重试', 'error');
    } finally {
        // 恢复发送按钮
        DOM.sendMessageBtn.disabled = false;
        DOM.sendMessageBtn.innerHTML = originalText;
    }
}

// 渲染留言列表
function renderMessages() {
    if (!DOM.messagesContainer) return;
    
    let filteredMessages = [...AppState.messages];
    
    // 应用筛选
    switch (AppState.currentFilter) {
        case 'today':
            filteredMessages = filteredMessages.filter(m => 
                m.date.includes('刚刚') || m.date.includes('分钟') || m.date.includes('小时')
            );
            break;
        case 'popular':
            filteredMessages.sort((a, b) => b.likes - a.likes);
            break;
        case 'mine':
            if (AppState.currentStudentId) {
                filteredMessages = filteredMessages.filter(m => 
                    m.author === AppState.currentStudentId
                );
            }
            break;
    }
    
    if (filteredMessages.length === 0) {
        DOM.messagesContainer.innerHTML = `
            <div class="text-center py-5">
                <i class="fas fa-inbox fa-3x text-muted mb-3"></i>
                <h5 class="text-muted">暂无留言</h5>
                <p class="text-muted">快来发表第一条留言吧！</p>
            </div>
        `;
        return;
    }
    
    let html = '';
    filteredMessages.forEach((message, index) => {
        html += renderMessageCard(message, index);
    });
    
    DOM.messagesContainer.innerHTML = html;
    updateLastUpdateTime();
}

// 渲染单个留言卡片
function renderMessageCard(message, index) {
    const moodIcons = {
        happy: { icon: 'fas fa-smile', color: 'text-warning', text: '开心' },
        neutral: { icon: 'fas fa-meh', color: 'text-secondary', text: '平静' },
        thinking: { icon: 'fas fa-thinking', color: 'text-info', text: '思考' },
        confused: { icon: 'fas fa-question-circle', color: 'text-primary', text: '困惑' },
        sad: { icon: 'fas fa-sad-tear', color: 'text-danger', text: '难过' }
    };
    
    const mood = moodIcons[message.mood] || moodIcons.neutral;
    const animationClass = index < 5 ? `animate__animated animate__fadeInUp` : '';
    const animationDelay = index < 10 ? `style="animation-delay: ${index * 0.1}s"` : '';
    
    return `
        <div class="message-card ${animationClass}" data-id="${message.id}" ${animationDelay}>
            <div class="message-header">
                <div class="message-author">
                    <i class="${message.authorIcon || 'fas fa-user'} fa-lg me-2"></i>
                    <span class="fw-bold">${escapeHtml(message.author)}</span>
                    ${message.author === AppState.currentStudentId ? 
                        '<span class="badge bg-info ms-2">我</span>' : ''}
                </div>
                <div class="message-time">
                    <i class="fas fa-clock me-1"></i>
                    <small>${message.time} · ${message.date}</small>
                </div>
            </div>
            
            <div class="message-content">
                ${escapeHtml(message.content)}
            </div>
            
            <div class="message-footer">
                <div class="message-mood">
                    <i class="${mood.icon} ${mood.color} fa-lg me-2"></i>
                    <span>${mood.text}</span>
                </div>
                
                <div class="message-actions">
                    <button class="btn btn-sm btn-outline-primary like-btn" onclick="likeMessage(${message.id})" 
                            data-likes="${message.likes}">
                        <i class="fas fa-thumbs-up me-1"></i>
                        <span class="like-count">${message.likes}</span>
                    </button>
                    ${message.author === AppState.currentStudentId || message.author === '匿名用户' ? `
                        <button class="btn btn-sm btn-outline-danger" onclick="deleteMessage(${message.id})">
                            <i class="fas fa-trash-alt"></i>
                        </button>
                    ` : ''}
                </div>
            </div>
        </div>
    `;
}

// 更新消息显示
function updateMessageDisplay(messageId) {
    const message = AppState.messages.find(m => m.id === messageId);
    if (!message) return;
    
    const messageElement = document.querySelector(`.message-card[data-id="${messageId}"]`);
    if (messageElement) {
        const likeBtn = messageElement.querySelector('.like-btn');
        const likeCount = messageElement.querySelector('.like-count');
        if (likeBtn && likeCount) {
            likeBtn.dataset.likes = message.likes;
            likeCount.textContent = message.likes;
            
            // 添加点赞动画
            likeBtn.classList.add('animate__animated', 'animate__heartBeat');
            setTimeout(() => {
                likeBtn.classList.remove('animate__animated', 'animate__heartBeat');
            }, 1000);
        }
    }
}

// 点赞留言
window.likeMessage = async function(messageId) {
    try {
        // 使用WebSocket
        if (AppState.ws && AppState.ws.readyState === WebSocket.OPEN) {
            AppState.ws.send(JSON.stringify({
                type: 'like_message',
                messageId: messageId
            }));
        } else {
            // 使用HTTP API
            const response = await fetch(`/api/messages/${messageId}/like`, {
                method: 'POST'
            });
            
            if (response.ok) {
                const result = await response.json();
                if (result.success) {
                    // 更新本地数据
                    const message = AppState.messages.find(m => m.id === messageId);
                    if (message) {
                        message.likes = result.likes || message.likes + 1;
                        updateMessageDisplay(messageId);
                    }
                }
            }
        }
    } catch (error) {
        console.error('点赞失败:', error);
        showToast('点赞失败', 'error');
    }
};

// 删除留言
window.deleteMessage = async function(messageId) {
    if (!confirm('确定要删除这条留言吗？此操作不可撤销。')) return;
    
    try {
        // 使用WebSocket
        if (AppState.ws && AppState.ws.readyState === WebSocket.OPEN) {
            AppState.ws.send(JSON.stringify({
                type: 'delete_message',
                messageId: messageId
            }));
        } else {
            // 使用HTTP API
            const response = await fetch(`/api/messages/${messageId}`, {
                method: 'DELETE'
            });
            
            if (response.ok) {
                const result = await response.json();
                if (result.success) {
                    // 从本地数据中移除
                    AppState.messages = AppState.messages.filter(m => m.id !== messageId);
                    renderMessages();
                    showToast('留言已删除', 'info');
                }
            }
        }
    } catch (error) {
        console.error('删除失败:', error);
        showToast('删除失败', 'error');
    }
};

// 更新统计显示
function updateStatsDisplay() {
    if (DOM.totalMessagesCount) {
        DOM.totalMessagesCount.textContent = AppState.stats.totalMessages || 0;
    }
    
    if (DOM.todayMessagesCount) {
        DOM.todayMessagesCount.textContent = AppState.stats.todayMessages || 0;
    }
    
    if (DOM.totalLikesCount) {
        DOM.totalLikesCount.textContent = AppState.stats.totalLikes || 0;
    }
    
    // 更新底部统计
    const footerMessages = document.getElementById('footerMessagesCount');
    const footerToday = document.getElementById('footerTodayCount');
    if (footerMessages) footerMessages.textContent = AppState.stats.totalMessages || 0;
    if (footerToday) footerToday.textContent = AppState.stats.todayMessages || 0;
    
    // 更新活跃度
    updateActivityStats();
}

// 更新在线人数显示
function updateOnlineCountDisplay() {
    if (DOM.onlineCount) {
        DOM.onlineCount.textContent = AppState.onlineCount;
    }
    
    const footerOnline = document.getElementById('footerOnlineCount');
    if (footerOnline) {
        footerOnline.textContent = AppState.onlineCount;
    }
}

// 更新活跃度统计
function updateActivityStats() {
    const activityPercent = Math.min((AppState.stats.todayMessages || 0) / 50 * 100, 100);
    const activityBar = document.getElementById('activityBar');
    const activityPercentEl = document.getElementById('activityPercent');
    
    if (activityBar) {
        activityBar.style.width = `${activityPercent}%`;
    }
    
    if (activityPercentEl) {
        activityPercentEl.textContent = `${Math.round(activityPercent)}%`;
    }
    
    // 更新今日活跃
    const activeToday = Math.min((AppState.stats.todayMessages || 0) + 5, 30);
    const activeTodayEl = document.getElementById('activeToday');
    if (activeTodayEl) {
        activeTodayEl.textContent = activeToday;
    }
    
    const messagesTodayEl = document.getElementById('messagesToday');
    if (messagesTodayEl) {
        messagesTodayEl.textContent = AppState.stats.todayMessages || 0;
    }
}

// 更新最后更新时间
function updateLastUpdateTime() {
    const now = new Date();
    const timeString = now.toLocaleTimeString('zh-CN', { 
        hour: '2-digit', 
        minute: '2-digit',
        second: '2-digit'
    });
    
    const lastUpdateEl = document.getElementById('lastUpdateTime');
    if (lastUpdateEl) {
        lastUpdateEl.textContent = timeString;
    }
}

// 更新字数统计
function updateCharCount() {
    if (!DOM.newMessageInput || !DOM.charCount) return;
    
    const length = DOM.newMessageInput.value.length;
    DOM.charCount.textContent = length;
    
    // 动态颜色
    if (length >= 450) {
        DOM.charCount.style.color = '#e63946';
    } else if (length >= 300) {
        DOM.charCount.style.color = '#f72585';
    } else if (length >= 200) {
        DOM.charCount.style.color = '#f8961e';
    } else {
        DOM.charCount.style.color = '#4361ee';
    }
}

// 清空表单
function clearForm() {
    if (DOM.newMessageInput) {
        DOM.newMessageInput.value = '';
        updateCharCount();
    }
    
    // 重置心情
    document.querySelectorAll('.mood-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    const defaultMood = document.querySelector('[data-mood="happy"]');
    if (defaultMood) defaultMood.classList.add('active');
    
    // 重置身份选择
    const anonymousRadio = document.getElementById('anonymous');
    if (anonymousRadio) anonymousRadio.checked = true;
    
    const nicknameField = document.getElementById('nicknameField');
    if (nicknameField) nicknameField.style.display = 'none';
    
    const nicknameInput = document.querySelector('#nicknameField input');
    if (nicknameInput) nicknameInput.value = '';
    
    // 聚焦输入框
    if (DOM.newMessageInput) DOM.newMessageInput.focus();
    
    showToast('表单已清空', 'info');
}

// 刷新留言
async function refreshMessages() {
    const refreshBtn = document.getElementById('refreshMessagesBtn');
    const originalHTML = refreshBtn.innerHTML;
    
    refreshBtn.disabled = true;
    refreshBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>刷新中';
    
    try {
        // 使用WebSocket请求新数据
        if (AppState.ws && AppState.ws.readyState === WebSocket.OPEN) {
            AppState.ws.send(JSON.stringify({
                type: 'get_messages',
                filter: AppState.currentFilter
            }));
            
            AppState.ws.send(JSON.stringify({
                type: 'get_stats'
            }));
        } else {
            // 使用HTTP API
            await loadInitialData();
        }
        
        showToast('留言已刷新', 'success');
    } catch (error) {
        console.error('刷新失败:', error);
        showToast('刷新失败', 'error');
    } finally {
        refreshBtn.disabled = false;
        refreshBtn.innerHTML = originalHTML;
    }
}

// 切换自动刷新
function toggleAutoRefresh() {
    AppState.autoRefresh = !AppState.autoRefresh;
    const toggleBtn = document.getElementById('autoRefreshToggle');
    
    if (AppState.autoRefresh) {
        startAutoRefresh();
        if (toggleBtn) {
            toggleBtn.innerHTML = '<i class="fas fa-pause me-2"></i>暂停';
            toggleBtn.classList.remove('btn-outline-success');
            toggleBtn.classList.add('btn-success');
        }
        showToast('已开启自动刷新', 'success');
    } else {
        stopAutoRefresh();
        if (toggleBtn) {
            toggleBtn.innerHTML = '<i class="fas fa-play me-2"></i>自动';
            toggleBtn.classList.remove('btn-success');
            toggleBtn.classList.add('btn-outline-success');
        }
        showToast('已关闭自动刷新', 'info');
    }
}

// 开始自动刷新
function startAutoRefresh() {
    AppState.autoRefresh = true;
    if (AppState.refreshInterval) clearInterval(AppState.refreshInterval);
    
    AppState.refreshInterval = setInterval(() => {
        if (AppState.autoRefresh && AppState.isConnected) {
            refreshMessages();
        }
    }, 30000); // 30秒刷新一次
}

// 停止自动刷新
function stopAutoRefresh() {
    AppState.autoRefresh = false;
    if (AppState.refreshInterval) {
        clearInterval(AppState.refreshInterval);
        AppState.refreshInterval = null;
    }
}

// 添加通知
function addNotification(notification) {
    AppState.notifications.unshift({
        id: Date.now(),
        ...notification,
        read: false
    });
    
    renderNotifications();
    
    // 更新徽章
    const unreadCount = AppState.notifications.filter(n => !n.read).length;
    if (DOM.notificationBadge) {
        if (unreadCount > 0) {
            DOM.notificationBadge.textContent = unreadCount;
            DOM.notificationBadge.classList.remove('d-none');
            
            // 添加动画
            DOM.notificationBadge.classList.add('animate__animated', 'animate__bounce');
            setTimeout(() => {
                DOM.notificationBadge.classList.remove('animate__animated', 'animate__bounce');
            }, 1000);
        } else {
            DOM.notificationBadge.classList.add('d-none');
        }
    }
}

// 渲染通知列表
function renderNotifications() {
    if (!DOM.notificationsList) return;
    
    if (AppState.notifications.length === 0) {
        DOM.notificationsList.innerHTML = `
            <div class="text-center py-4">
                <i class="fas fa-bell-slash fa-2x text-muted mb-2"></i>
                <p class="text-muted small">暂无通知</p>
            </div>
        `;
        return;
    }
    
    let html = '';
    AppState.notifications.slice(0, 10).forEach(notification => {
        html += `
            <div class="notification-item ${notification.read ? '' : 'unread'}" data-id="${notification.id}">
                <div class="d-flex">
                    <div class="flex-shrink-0">
                        <i class="${notification.icon} fa-lg"></i>
                    </div>
                    <div class="flex-grow-1 ms-3">
                        <div class="fw-medium">${notification.title || '通知'}</div>
                        <div class="text-muted small">${notification.content}</div>
                        <div class="text-muted small mt-1">
                            <i class="fas fa-clock me-1"></i>
                            ${notification.time || '刚刚'}
                        </div>
                    </div>
                </div>
            </div>
        `;
    });
    
    DOM.notificationsList.innerHTML = html;
}

// 清空通知
function clearNotifications() {
    if (AppState.notifications.length === 0) {
        showToast('暂无通知可清空', 'info');
        return;
    }
    
    if (confirm('确定要清空所有通知吗？')) {
        AppState.notifications = [];
        renderNotifications();
        
        if (DOM.notificationBadge) {
            DOM.notificationBadge.classList.add('d-none');
        }
        
        showToast('通知已清空', 'success');
    }
}

// 标记通知为已读
function markNotificationsAsRead() {
    AppState.notifications.forEach(n => n.read = true);
    renderNotifications();
    
    if (DOM.notificationBadge) {
        DOM.notificationBadge.classList.add('d-none');
    }
}

// 显示欢迎信息
function showWelcome() {
    setTimeout(() => {
        showToast('👋 欢迎来到信管班级树洞！', 'success', 4000);
        
        // 添加初始通知
        addNotification({
            type: 'system',
            icon: 'fas fa-info-circle text-primary',
            title: '欢迎使用',
            content: '欢迎来到信管班级树洞留言系统！在这里可以畅所欲言～',
            time: '刚刚'
        });
    }, 1500);
}

// 显示错误
function showError(message) {
    showToast(message, 'error');
    
    // 在消息容器显示错误
    if (DOM.messagesContainer) {
        DOM.messagesContainer.innerHTML = `
            <div class="text-center py-5">
                <i class="fas fa-exclamation-triangle fa-3x text-warning mb-3"></i>
                <h5 class="text-warning">数据加载失败</h5>
                <p class="text-muted">${message}</p>
                <button class="btn btn-primary mt-3" onclick="location.reload()">
                    <i class="fas fa-redo me-2"></i>重新加载
                </button>
            </div>
        `;
    }
}

// 播放通知声音
function playNotificationSound() {
    try {
        // 创建简单的通知声音
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        oscillator.frequency.value = 800;
        oscillator.type = 'sine';
        
        gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.1);
        
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.1);
    } catch (error) {
        // 音频播放失败，忽略
    }
}

// 工具函数
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Toast通知
function showToast(message, type = 'info', duration = 3000) {
    const bgColor = type === 'success' ? 'linear-gradient(to right, #00b09b, #96c93d)' :
                    type === 'warning' ? 'linear-gradient(to right, #f7971e, #ffd200)' :
                    type === 'error' ? 'linear-gradient(to right, #ff416c, #ff4b2b)' :
                    'linear-gradient(to right, #4361ee, #3a0ca3)';
    
    Toastify({
        text: message,
        duration: duration,
        gravity: "bottom",
        position: "left",
        backgroundColor: bgColor,
        className: "animate__animated animate__fadeInUp",
        stopOnFocus: true
    }).showToast();
}

// 页面卸载时清理
window.addEventListener('beforeunload', () => {
    if (AppState.ws) {
        AppState.ws.close();
    }
    stopAutoRefresh();
});