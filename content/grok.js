// Grok Content Script
// 负责操作Grok页面：输入问题、发送、获取回答

class GrokController {
    constructor() {
        this.platform = 'grok';
        this.isReady = false;
        this.isProcessing = false;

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
        this.setupMessageListener();

        setTimeout(() => {
            this.notifyReady();
        }, 3000);
    }

    setupMessageListener() {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            console.log(`[${this.platform}] 收到消息:`, message.type);

            if (message.type === 'SUBMIT_QUESTION' || message.type === 'NEW_QUESTION') {
                console.log(`[${this.platform}] 收到${message.type === 'NEW_QUESTION' ? '新问题' : '问题'}，开始处理`);
                this.submitQuestion(message.question)
                    .then(() => sendResponse({ success: true }))
                    .catch(err => {
                        console.error(`[${this.platform}] 错误:`, err);
                        sendResponse({ success: false, error: err.message });
                    });
                return true;
            }

            return false;
        });
    }

    notifyReady() {
        this.isReady = true;
        console.log(`[${this.platform}] 通知Background就绪`);
        chrome.runtime.sendMessage({
            type: 'CONTENT_READY',
            platform: this.platform
        }).catch(err => {
            console.error(`[${this.platform}] 通知失败:`, err);
        });
    }

    async submitQuestion(question) {
        if (this.isProcessing) {
            console.warn(`[${this.platform}] 正在处理中，跳过`);
            return;
        }

        this.isProcessing = true;
        console.log(`[${this.platform}] 开始提交问题: "${question}"`);

        try {
            // 1. 查找输入框
            console.log(`[${this.platform}] 查找输入框...`);
            const input = await this.findInput();
            if (!input) {
                throw new Error('找不到输入框');
            }
            console.log(`[${this.platform}] 找到输入框:`, input.tagName);

            // 2. 输入问题
            await this.fillInput(input, question);
            console.log(`[${this.platform}] 问题已输入`);

            // 3. 等待按钮启用并点击发送
            await this.delay(1000);
            console.log(`[${this.platform}] 查找发送按钮...`);
            const sent = await this.clickSendButton();

            if (!sent) {
                console.log(`[${this.platform}] 尝试按Enter发送`);
                this.pressEnter(input);
            }

            console.log(`[${this.platform}] 已发送`);

            // 4. 监听回答
            await this.delay(1000);
            this.observeResponse();

        } catch (error) {
            console.error(`[${this.platform}] 提交问题失败:`, error.message);
            this.isProcessing = false;

            chrome.runtime.sendMessage({
                type: 'AI_RESPONSE',
                platform: this.platform,
                content: `[错误] ${error.message}`
            }).catch(() => {});
        }
    }

    async findInput() {
        // 方法1: 通过placeholder查找（最可靠）
        const textareas = document.querySelectorAll('textarea');
        for (const ta of textareas) {
            const placeholder = (ta.placeholder || '').toLowerCase();
            if (placeholder.includes('ask') ||
                placeholder.includes('anything') ||
                placeholder.includes('想知道') ||
                placeholder.includes('问') ||
                placeholder.includes('grok')) {
                console.log(`[${this.platform}] 通过placeholder找到输入框`);
                return ta;
            }
        }

        // 方法2: 通过aria-label查找
        const ariaInput = document.querySelector('textarea[aria-label*="Ask"], textarea[aria-label*="问"]');
        if (ariaInput) {
            console.log(`[${this.platform}] 通过aria-label找到输入框`);
            return ariaInput;
        }

        // 方法3: 返回第一个可见的textarea
        for (const ta of textareas) {
            if (ta.offsetParent !== null && !ta.disabled) {
                console.log(`[${this.platform}] 使用第一个可见textarea`);
                return ta;
            }
        }

        // 方法4: 等待元素出现
        console.log(`[${this.platform}] 等待输入框出现...`);
        return await this.waitForElement('textarea', 10000);
    }

    async clickSendButton() {
        // 关键选择器：button[data-testid="chat-submit"]
        const sendBtn = document.querySelector('button[data-testid="chat-submit"]');

        if (sendBtn) {
            // 检查按钮是否启用（没有disabled属性）
            if (!sendBtn.disabled) {
                console.log(`[${this.platform}] 找到发送按钮，点击`);
                sendBtn.click();
                return true;
            } else {
                console.log(`[${this.platform}] 发送按钮存在但已禁用，等待启用...`);

                // 等待按钮启用
                for (let i = 0; i < 10; i++) {
                    await this.delay(500);
                    if (!sendBtn.disabled) {
                        console.log(`[${this.platform}] 按钮已启用，点击`);
                        sendBtn.click();
                        return true;
                    }
                }

                console.warn(`[${this.platform}] 按钮未启用`);
            }
        }

        // 备选方案：查找其他可能的发送按钮
        const selectors = [
            'button[aria-label="提交"]',
            'button[aria-label="Send"]',
            'button[aria-label="发送"]',
        ];

        for (const selector of selectors) {
            const btn = document.querySelector(selector);
            if (btn && !btn.disabled) {
                console.log(`[${this.platform}] 找到备选发送按钮: ${selector}`);
                btn.click();
                return true;
            }
        }

        return false;
    }

    pressEnter(element) {
        // 触发完整的Enter键事件序列
        const events = [
            new KeyboardEvent('keydown', {
                key: 'Enter',
                code: 'Enter',
                keyCode: 13,
                which: 13,
                bubbles: true,
                cancelable: true
            }),
            new KeyboardEvent('keypress', {
                key: 'Enter',
                code: 'Enter',
                keyCode: 13,
                which: 13,
                bubbles: true,
                cancelable: true
            }),
            new KeyboardEvent('keyup', {
                key: 'Enter',
                code: 'Enter',
                keyCode: 13,
                which: 13,
                bubbles: true,
                cancelable: true
            })
        ];

        events.forEach(event => element.dispatchEvent(event));
    }

    async fillInput(element, text) {
        element.focus();
        await this.delay(300);

        // 清空现有内容
        element.value = '';
        element.dispatchEvent(new Event('input', { bubbles: true }));
        await this.delay(100);

        // 模拟逐字符键盘输入（这是让React检测到变化的关键）
        console.log(`[${this.platform}] 模拟键盘输入: "${text}"`);
        for (let i = 0; i < text.length; i++) {
            const char = text[i];

            // keydown
            element.dispatchEvent(new KeyboardEvent('keydown', {
                key: char,
                code: `Key${char.toUpperCase()}`,
                bubbles: true
            }));

            // 设置值
            element.value += char;

            // input事件
            element.dispatchEvent(new InputEvent('input', {
                bubbles: true,
                inputType: 'insertText',
                data: char
            }));

            // keyup
            element.dispatchEvent(new KeyboardEvent('keyup', {
                key: char,
                code: `Key${char.toUpperCase()}`,
                bubbles: true
            }));
        }

        await this.delay(500);

        // 验证是否设置成功
        console.log(`[${this.platform}] 输入后值: "${element.value}"`);
    }

    observeResponse() {
        console.log(`[${this.platform}] 开始监听回答`);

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
                return;
            }

            // 获取最新回答
            const content = this.getLatestResponse();
            if (!content) {
                return;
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
        // Grok的回答选择器
        const selectors = [
            '[data-testid="assistant-message"]',
            '[data-message-author-role="assistant"]',
            '.message-content',
            '.assistant-message',
            '[role="assistant"]',
        ];

        for (const selector of selectors) {
            const elements = document.querySelectorAll(selector);
            if (elements.length > 0) {
                return elements[elements.length - 1].innerText.trim();
            }
        }

        return null;
    }

    isGenerating() {
        // 检查是否有停止按钮
        const stopSelectors = [
            'button[aria-label="Stop"]',
            'button[aria-label="停止"]',
            'button[data-testid="stop-button"]',
        ];

        for (const selector of stopSelectors) {
            if (document.querySelector(selector)) {
                return true;
            }
        }

        return false;
    }

    sendResponse(content) {
        console.log(`[${this.platform}] 发送回答，长度: ${content.length}`);
        chrome.runtime.sendMessage({
            type: 'AI_RESPONSE',
            platform: this.platform,
            content
        }).catch(err => {
            console.error(`[${this.platform}] 发送回答失败:`, err);
        });
    }

    waitForElement(selector, timeout = 10000) {
        return new Promise((resolve) => {
            const el = document.querySelector(selector);
            if (el) {
                resolve(el);
                return;
            }

            const observer = new MutationObserver(() => {
                const el = document.querySelector(selector);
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

// 初始化
const grokController = new GrokController();
