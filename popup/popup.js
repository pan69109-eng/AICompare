// AI多平台对比助手 - Popup逻辑

class PopupController {
    constructor() {
        this.isRunning = false;
        this.currentTaskId = null;
        this.results = {};
        this.platformConfig = {
            chatgpt: { name: 'ChatGPT', icon: '🤖', color: '#10a37f' },
            gemini: { name: 'Gemini', icon: '✨', color: '#4285f4' },
            grok: { name: 'Grok', icon: '⚡', color: '#1da1f2' },
            deepseek: { name: 'DeepSeek', icon: '🔍', color: '#ff6b35' }
        };

        this.init();
    }

    init() {
        this.bindElements();
        this.bindEvents();
        this.checkConfig();
        this.setupMessageListener();
        this.loadHistory();
        this.loadCurrentTask(); // 加载当前任务状态
    }

    bindElements() {
        this.questionInput = document.getElementById('questionInput');
        this.startBtn = document.getElementById('startBtn');
        this.statusBar = document.getElementById('statusBar');
        this.statusText = document.getElementById('statusText');
        this.configWarning = document.getElementById('configWarning');
        this.progressSection = document.getElementById('progressSection');
        this.progressList = document.getElementById('progressList');
        this.resultsSection = document.getElementById('resultsSection');
        this.platformResults = document.getElementById('platformResults');
        this.synthesisResult = document.getElementById('synthesisResult');
        this.synthesisContent = document.getElementById('synthesisContent');
    }

    bindEvents() {
        // 开始按钮
        this.startBtn.addEventListener('click', () => this.startCompare());

        // 回车发送
        this.questionInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.startCompare();
            }
        });

        // 平台选择
        document.querySelectorAll('.chip').forEach(chip => {
            chip.addEventListener('click', (e) => {
                e.preventDefault(); // 阻止默认行为
                const checkbox = chip.querySelector('input');
                const isActive = chip.classList.toggle('active');
                checkbox.checked = isActive;
            });
        });

        // 设置按钮
        document.getElementById('settingsBtn')?.addEventListener('click', () => {
            chrome.runtime.openOptionsPage();
        });

        // 打开设置（配置警告中）
        document.getElementById('openSettings')?.addEventListener('click', () => {
            chrome.runtime.openOptionsPage();
        });

        // 历史记录按钮
        document.getElementById('historyBtn')?.addEventListener('click', () => {
            this.showHistory();
        });
    }

    async checkConfig() {
        try {
            const config = await chrome.storage.local.get(['mimoApiKey']);
            if (!config.mimoApiKey) {
                this.configWarning.classList.remove('hidden');
                this.startBtn.disabled = true;
            }
        } catch (error) {
            console.error('检查配置失败:', error);
        }
    }

    setupMessageListener() {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            console.log('Popup收到消息:', message.type, message);

            switch (message.type) {
                case 'TASK_STARTED':
                    this.handleTaskStarted(message);
                    break;
                case 'PLATFORM_LOADING':
                    this.handlePlatformLoading(message);
                    break;
                case 'PLATFORM_RESULT':
                    console.log('Popup收到PLATFORM_RESULT:', message.platform, message.content?.length);
                    this.handlePlatformResult(message);
                    break;
                case 'SYNTHESIZING':
                    this.handleSynthesizing();
                    break;
                case 'SYNTHESIS_COMPLETE':
                    this.handleSynthesisComplete(message);
                    break;
                case 'TASK_ERROR':
                    this.handleTaskError(message);
                    break;
            }

            // 返回false使用同步响应
            return false;
        });
    }

    async startCompare() {
        const question = this.questionInput.value.trim();
        if (!question) {
            this.showError('请输入问题');
            return;
        }

        const platforms = this.getSelectedPlatforms();
        if (platforms.length === 0) {
            this.showError('请至少选择一个平台');
            return;
        }

        // 生成任务ID
        this.currentTaskId = `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        this.isRunning = true;
        this.results = {};

        // 更新UI状态
        this.startBtn.disabled = true;
        this.startBtn.textContent = '🔄 查询中...';
        this.showStatus('正在启动任务...');
        this.showProgress(platforms);
        this.hideResults();

        // 发送开始消息
        chrome.runtime.sendMessage({
            type: 'START_COMPARE',
            taskId: this.currentTaskId,
            question,
            platforms
        });
    }

    getSelectedPlatforms() {
        return Array.from(
            document.querySelectorAll('.chip.active')
        ).map(chip => chip.dataset.platform);
    }

    handleTaskStarted(message) {
        console.log('任务已开始:', message.taskId);
    }

    handlePlatformLoading(message) {
        const { platform } = message;
        this.updateProgress(platform, 'loading');
        this.showStatus(`正在查询 ${this.platformConfig[platform]?.name || platform}...`);
    }

    handlePlatformResult(message) {
        const { platform, content } = message;
        this.results[platform] = content;
        this.updateProgress(platform, 'completed');
        this.showResult(platform, content);
        this.resultsSection.classList.remove('hidden');
    }

    handleSynthesizing() {
        this.showStatus('正在整合分析...');
        this.updateProgress('synthesis', 'loading');
    }

    handleSynthesisComplete(message) {
        const { content } = message;
        this.showSynthesis(content);
        this.updateProgress('synthesis', 'completed');
        this.showStatus('✅ 对比完成！');
        this.resetState();
        this.saveToHistory();
    }

    handleTaskError(message) {
        const { error } = message;
        this.showError(error);
        this.resetState();
    }

    showProgress(platforms) {
        this.progressSection.classList.remove('hidden');
        this.progressList.innerHTML = '';

        for (const platform of platforms) {
            const config = this.platformConfig[platform];
            const item = document.createElement('div');
            item.className = 'progress-item pending';
            item.dataset.platform = platform;
            item.innerHTML = `
                <span class="platform-icon">${config?.icon || '❓'}</span>
                <span class="platform-name">${config?.name || platform}</span>
                <span class="status-icon">⏳</span>
            `;
            this.progressList.appendChild(item);
        }

        // 添加整合分析进度
        const synthesisItem = document.createElement('div');
        synthesisItem.className = 'progress-item pending';
        synthesisItem.dataset.platform = 'synthesis';
        synthesisItem.innerHTML = `
            <span class="platform-icon">📊</span>
            <span class="platform-name">整合分析</span>
            <span class="status-icon">⏳</span>
        `;
        this.progressList.appendChild(synthesisItem);
    }

    updateProgress(platform, status) {
        const item = this.progressList.querySelector(`[data-platform="${platform}"]`);
        if (!item) return;

        item.className = `progress-item ${status}`;
        const statusIcon = item.querySelector('.status-icon');

        switch (status) {
            case 'loading':
                statusIcon.textContent = '🔄';
                break;
            case 'completed':
                statusIcon.textContent = '✅';
                break;
            case 'error':
                statusIcon.textContent = '❌';
                break;
            default:
                statusIcon.textContent = '⏳';
        }
    }

    showResult(platform, content) {
        const config = this.platformConfig[platform];
        const existingCard = this.platformResults.querySelector(`[data-platform="${platform}"]`);

        if (existingCard) {
            existingCard.querySelector('.result-card-content').textContent = content;
        } else {
            const card = document.createElement('div');
            card.className = 'result-card fade-in';
            card.dataset.platform = platform;
            card.innerHTML = `
                <div class="result-card-header ${platform}">
                    <span>${config?.icon || '❓'}</span>
                    <span>${config?.name || platform}</span>
                </div>
                <div class="result-card-content">${this.escapeHtml(content)}</div>
            `;
            this.platformResults.appendChild(card);
        }
    }

    showSynthesis(content) {
        this.synthesisResult.classList.remove('hidden');
        this.synthesisContent.innerHTML = this.markdownToHtml(content);
    }

    hideResults() {
        this.resultsSection.classList.add('hidden');
        this.platformResults.innerHTML = '';
        this.synthesisResult.classList.add('hidden');
        this.synthesisContent.innerHTML = '';
    }

    showStatus(text) {
        this.statusBar.classList.remove('hidden');
        this.statusText.textContent = text;
    }

    showError(text) {
        this.statusBar.classList.remove('hidden');
        this.statusBar.style.background = '#f8d7da';
        this.statusBar.style.color = '#721c24';
        this.statusText.textContent = `❌ ${text}`;
    }

    resetState() {
        this.isRunning = false;
        this.currentTaskId = null;
        this.startBtn.disabled = false;
        this.startBtn.textContent = '🚀 开始对比';
        this.statusBar.style.background = '#e3f2fd';
        this.statusBar.style.color = '#1976d2';
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    markdownToHtml(md) {
        if (!md) return '';

        // 简单的Markdown转HTML
        let html = md
            // 代码块
            .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
            // 行内代码
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            // 标题
            .replace(/^### (.*$)/gm, '<h3>$1</h3>')
            .replace(/^## (.*$)/gm, '<h2>$1</h2>')
            .replace(/^# (.*$)/gm, '<h1>$1</h1>')
            // 粗体
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            // 斜体
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            // 无序列表
            .replace(/^\s*[-*]\s+(.*$)/gm, '<li>$1</li>')
            // 有序列表
            .replace(/^\s*\d+\.\s+(.*$)/gm, '<li>$1</li>')
            // 段落
            .replace(/\n\n/g, '</p><p>')
            // 换行
            .replace(/\n/g, '<br>');

        // 包装列表项
        html = html.replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>');

        // 包装段落
        if (!html.startsWith('<')) {
            html = '<p>' + html + '</p>';
        }

        return html;
    }

    async saveToHistory() {
        try {
            const history = await this.getHistory();
            history.unshift({
                id: this.currentTaskId,
                question: this.questionInput.value.trim(),
                platforms: this.getSelectedPlatforms(),
                results: this.results,
                timestamp: Date.now()
            });

            // 只保留最近20条
            if (history.length > 20) {
                history.length = 20;
            }

            await chrome.storage.local.set({ history });
        } catch (error) {
            console.error('保存历史记录失败:', error);
        }
    }

    async getHistory() {
        try {
            const { history } = await chrome.storage.local.get('history');
            return history || [];
        } catch (error) {
            return [];
        }
    }

    async loadHistory() {
        // 预加载历史记录（用于后续显示）
        await this.getHistory();
    }

    async loadCurrentTask() {
        try {
            const data = await chrome.storage.local.get(['currentTaskId', 'task_*']);

            if (!data.currentTaskId) {
                console.log('Popup: 没有当前任务');
                return;
            }

            const taskId = data.currentTaskId;
            const taskData = data[`task_${taskId}`];

            if (!taskData) {
                console.log('Popup: 任务数据不存在');
                return;
            }

            console.log('Popup: 加载当前任务', taskData);

            // 恢复任务状态
            this.currentTaskId = taskId;
            this.results = {};

            // 显示进度
            if (taskData.platforms) {
                this.showProgress(taskData.platforms);
            }

            // 恢复各平台结果
            if (taskData.results) {
                this.resultsSection.classList.remove('hidden');

                for (const [platform, result] of Object.entries(taskData.results)) {
                    if (result.status === 'completed' && result.content) {
                        this.results[platform] = result.content;
                        this.updateProgress(platform, 'completed');
                        this.showResult(platform, result.content);
                    } else if (result.status === 'loading') {
                        this.updateProgress(platform, 'loading');
                    }
                }
            }

            // 恢复整合结果
            if (taskData.synthesis) {
                this.showSynthesis(taskData.synthesis);
                this.showStatus('✅ 对比完成！');
                this.resetState();
            } else if (taskData.status === 'running') {
                this.isRunning = true;
                this.startBtn.disabled = true;
                this.startBtn.textContent = '🔄 查询中...';
                this.showStatus('正在查询...');
            }

        } catch (error) {
            console.error('Popup: 加载任务状态失败', error);
        }
    }

    showHistory() {
        // TODO: 实现历史记录显示界面
        alert('历史记录功能开发中...');
    }
}

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    new PopupController();
});
