// DeepSeek Content Script
// 负责操作DeepSeek页面：输入问题、发送、获取回答
// 注意：DeepSeek需要登录才能使用

class DeepSeekController {
    constructor() {
        this.platform = 'deepseek';
        this.isReady = false;
        this.isProcessing = false;

        // 选择器配置
        this.selectors = {
            input: [
                'textarea[placeholder*="输入"]',
                'textarea[placeholder*="Enter"]',
                'textarea.chat-input',
                '#chat-input',
                'textarea'
            ],
            sendButton: [
                'button[data-testid="send-button"]',
                'button[aria-label="发送"]',
                'button.send-btn',
                'button:has(svg[class*="send"])',
                'form button[type="submit"]'
            ],
            response: [
                '.markdown-body',
                '.ds-markdown',
                '.ds-markdown--block',
                '[class*="markdown"]',
                '.message-content',
                '[data-role="assistant"]',
                '.assistant-message',
                '.response-text',
                'div[class*="assistant"]',
                'div[class*="bot"]'
            ],
            stopButton: [
                'button[aria-label="停止"]',
                'button[aria-label="Stop"]',
                'button.stop-btn',
                'button:has(svg[class*="stop"])'
            ],
            loginRequired: [
                'a[href*="sign_in"]',
                'button:contains("登录")',
                '.login-required'
            ]
        };

        this.init();
    }

    init() {
        console.log(`[${this.platform}] Content Script 初始化`);

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.onReady());
        } else {
            this.onReady();
        }
    }

    onReady() {
        console.log(`[${this.platform}] 页面就绪`);

        // 检查是否需要登录
        if (this.isLoginPage()) {
            console.warn(`[${this.platform}] 需要登录，跳过`);
            chrome.runtime.sendMessage({
                type: 'AI_RESPONSE',
                platform: this.platform,
                content: '[需要登录] 请先登录DeepSeek'
            });
            return;
        }

        this.setupMessageListener();

        setTimeout(() => {
            this.notifyReady();
        }, 2000);
    }

    isLoginPage() {
        const url = window.location.href;
        if (url.includes('sign_in') || url.includes('login')) {
            return true;
        }

        for (const selector of this.selectors.loginRequired) {
            try {
                if (document.querySelector(selector)) {
                    return true;
                }
            } catch (e) {}
        }

        return false;
    }

    setupMessageListener() {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            console.log(`[${this.platform}] 收到消息:`, message.type);

            switch (message.type) {
                case 'SUBMIT_QUESTION':
                case 'NEW_QUESTION':
                    console.log(`[${this.platform}] 收到${message.type === 'NEW_QUESTION' ? '新问题' : '问题'}，开始处理`);
                    this.submitQuestion(message.question);
                    sendResponse({ success: true });
                    break;

                case 'PING':
                    sendResponse({ alive: true });
                    break;
            }

            return true;
        });
    }

    notifyReady() {
        this.isReady = true;
        chrome.runtime.sendMessage({
            type: 'CONTENT_READY',
            platform: this.platform
        });
        console.log(`[${this.platform}] 已通知Background就绪`);
    }

    async submitQuestion(question) {
        if (this.isProcessing) {
            console.warn(`[${this.platform}] 正在处理中，跳过`);
            return;
        }

        this.isProcessing = true;
        console.log(`[${this.platform}] 开始提交问题`);

        try {
            // 1. 等待输入框
            const input = await this.waitForAnyElement(this.selectors.input, 20000);
            if (!input) {
                throw new Error('找不到输入框');
            }

            // 2. 输入问题
            await this.fillInput(input, question);
            console.log(`[${this.platform}] 问题已输入`);

            // 3. 等待并点击发送按钮
            await this.delay(800);
            const sendButton = await this.waitForAnyElement(this.selectors.sendButton, 5000);
            if (!sendButton) {
                // 尝试按Enter发送
                console.log(`[${this.platform}] 尝试按Enter发送`);
                input.dispatchEvent(new KeyboardEvent('keydown', {
                    key: 'Enter',
                    code: 'Enter',
                    keyCode: 13,
                    which: 13,
                    bubbles: true
                }));
            } else {
                sendButton.click();
            }

            console.log(`[${this.platform}] 已发送`);

            // 4. 监听回答
            this.observeResponse();

        } catch (error) {
            console.error(`[${this.platform}] 提交问题失败:`, error);
            this.isProcessing = false;

            chrome.runtime.sendMessage({
                type: 'AI_RESPONSE',
                platform: this.platform,
                content: `[错误] ${error.message}`
            });
        }
    }

    async fillInput(element, text) {
        element.focus();
        await this.delay(200);

        if (element.contentEditable === 'true') {
            element.textContent = '';
            await this.delay(100);
            element.textContent = text;
            element.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
            element.value = '';
            element.dispatchEvent(new Event('input', { bubbles: true }));
            await this.delay(100);

            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
                window.HTMLTextAreaElement.prototype, 'value'
            ).set;
            nativeInputValueSetter.call(element, text);
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
        }

        await this.delay(300);
    }

    observeResponse() {
        console.log(`[${this.platform}] 开始监听回答`);
        console.log(`[${this.platform}] 回答选择器:`, this.selectors.response);

        let lastContent = '';
        let stableCount = 0;
        let checkCount = 0;
        const maxChecks = 120;

        const checkInterval = setInterval(() => {
            checkCount++;

            if (checkCount > maxChecks) {
                console.warn(`[${this.platform}] 监听超时`);
                clearInterval(checkInterval);
                this.isProcessing = false;

                const content = this.getLatestResponse();
                if (content) {
                    this.sendResponse(content);
                } else {
                    this.sendResponse('[超时] 未能获取回答');
                }
                return;
            }

            // 检查是否还在生成
            const isGenerating = this.isGenerating();
            if (isGenerating) {
                stableCount = 0;
                if (checkCount % 5 === 0) {
                    console.log(`[${this.platform}] 正在生成中...`);
                }
                return;
            }

            // 获取最新回答
            const content = this.getLatestResponse();
            if (!content) {
                if (checkCount % 10 === 0) {
                    console.log(`[${this.platform}] 未找到回答元素...`);
                }
                return;
            }

            if (checkCount % 5 === 0) {
                console.log(`[${this.platform}] 检测到内容，长度: ${content.length}`);
            }

            if (content === lastContent) {
                stableCount++;
                if (stableCount >= 3) {
                    console.log(`[${this.platform}] 回答完成，长度: ${content.length}`);
                    clearInterval(checkInterval);
                    this.isProcessing = false;
                    this.sendResponse(content);
                }
            } else {
                lastContent = content;
                stableCount = 0;
            }
        }, 1000);
    }

    getLatestResponse() {
        for (const selector of this.selectors.response) {
            try {
                const elements = document.querySelectorAll(selector);
                if (elements.length > 0) {
                    return elements[elements.length - 1].innerText.trim();
                }
            } catch (e) {}
        }
        return null;
    }

    isGenerating() {
        for (const selector of this.selectors.stopButton) {
            try {
                if (document.querySelector(selector)) {
                    return true;
                }
            } catch (e) {}
        }
        return false;
    }

    sendResponse(content) {
        console.log(`[${this.platform}] 准备发送回答，长度: ${content.length}`);

        try {
            const message = {
                type: 'AI_RESPONSE',
                platform: this.platform,
                content: content
            };

            console.log(`[${this.platform}] 发送消息:`, message.type, message.platform);

            chrome.runtime.sendMessage(message)
                .then(response => {
                    console.log(`[${this.platform}] 消息发送成功:`, response);
                })
                .catch(err => {
                    console.error(`[${this.platform}] 消息发送失败:`, err.message);
                    console.error(`[${this.platform}] 错误详情:`, err);
                });
        } catch (error) {
            console.error(`[${this.platform}] sendMessage异常:`, error);
        }
    }

    getElement(selectors) {
        for (const selector of selectors) {
            try {
                const el = document.querySelector(selector);
                if (el) return el;
            } catch (e) {}
        }
        return null;
    }

    getElements(selectors) {
        for (const selector of selectors) {
            try {
                const els = document.querySelectorAll(selector);
                if (els.length > 0) return Array.from(els);
            } catch (e) {}
        }
        return [];
    }

    waitForAnyElement(selectors, timeout = 10000) {
        return new Promise((resolve) => {
            const existing = this.getElement(selectors);
            if (existing) {
                resolve(existing);
                return;
            }

            const observer = new MutationObserver(() => {
                const el = this.getElement(selectors);
                if (el) {
                    observer.disconnect();
                    resolve(el);
                }
            });

            observer.observe(document.body, {
                childList: true,
                subtree: true
            });

            setTimeout(() => {
                observer.disconnect();
                resolve(null);
            }, timeout);
        });
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

const deepseekController = new DeepSeekController();
