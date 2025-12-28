// panel.js - 控制侧边面板功能
async function showStudents() {
    try {
        const response = await fetch('/api/students');
        const students = await response.json();
        
        const studentsList = document.getElementById('studentsList');
        studentsList.innerHTML = '';
        
        students.forEach(student => {
            const div = document.createElement('div');
            div.className = 'student-item';
            div.innerHTML = `
                <div>
                    <strong>${student.name}</strong>
                    <div class="student-id">学号: ${student.student_id}</div>
                </div>
                <div class="join-date">
                    ${new Date(student.created_at).toLocaleDateString()}
                </div>
            `;
            studentsList.appendChild(div);
        });
        
        document.getElementById('studentsPanel').classList.remove('hidden');
    } catch (error) {
        console.error('加载学生信息失败:', error);
    }
}

function showStats() {
    alert('数据统计功能开发中...');
}

function hidePanels() {
    document.getElementById('studentsPanel').classList.add('hidden');
}

// 清空按钮功能
document.getElementById('clearBtn')?.addEventListener('click', () => {
    if (confirm('确定要清空输入框吗？')) {
        document.getElementById('msgInput').value = '';
        document.getElementById('charCount').textContent = '0/200';
    }
});

// 刷新按钮功能
document.getElementById('refreshBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('refreshBtn');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 刷新中';
    btn.classList.add('refreshing');
    
    await loadMessages();
    
    btn.innerHTML = '<i class="fas fa-sync-alt"></i> 刷新';
    btn.classList.remove('refreshing');
    
    // 更新最后刷新时间
    document.getElementById('lastUpdate').textContent = 
        new Date().toLocaleTimeString('zh-CN');
});

// 排序按钮功能
let sortOrder = 'desc';
document.getElementById('sortBtn')?.addEventListener('click', () => {
    sortOrder = sortOrder === 'desc' ? 'asc' : 'desc';
    
    if (sortOrder === 'desc') {
        msgData.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        document.getElementById('sortBtn').innerHTML = 
            '<i class="fas fa-sort-amount-down"></i> 新→旧';
    } else {
        msgData.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        document.getElementById('sortBtn').innerHTML = 
            '<i class="fas fa-sort-amount-up"></i> 旧→新';
    }
    
    renderMessages();
});