// ChatGPT Content Script
// 负责操作ChatGPT页面：输入问题、发送、获取回答

class ChatGPTController {
    constructor() {
        this.platform = 'chatgpt';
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

            if (message.type === 'SUBMIT_QUESTION') {
                this.submitQuestion(message.question)
                    .then(() => sendResponse({ success: true }))
                    .catch(err => {
                        console.error(`[${this.platform}] 错误:`, err);
                        sendResponse({ success: false, error: err.message });
                    });
                return true;
            }

            // 新增：处理新问题（在现有会话中继续）
            if (message.type === 'NEW_QUESTION') {
                console.log(`[${this.platform}] 收到新问题，在现有会话中继续`);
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
            // 1. 查找输入框 - 使用多种方式
            console.log(`[${this.platform}] 查找输入框...`);
            const input = await this.findInput();
            if (!input) {
                throw new Error('找不到输入框');
            }
            console.log(`[${this.platform}] 找到输入框:`, input.tagName, input.id || input.className);

            // 2. 输入问题
            await this.fillInput(input, question);
            console.log(`[${this.platform}] 问题已输入`);

            // 3. 等待并点击发送按钮
            await this.delay(1000);
            console.log(`[${this.platform}] 查找发送按钮...`);
            const sent = await this.clickSendButton(input);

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
        // 方法1: 通过ID查找（可能是div或textarea）
        let input = document.querySelector('#prompt-textarea');
        if (input) {
            console.log(`[${this.platform}] 通过ID找到输入框:`, input.tagName);
            return input;
        }

        // 方法2: 通过contenteditable查找（ChatGPT用的是div）
        input = document.querySelector('div[contenteditable="true"]#prompt-textarea');
        if (input) {
            console.log(`[${this.platform}] 通过contenteditable找到输入框`);
            return input;
        }

        // 方法3: 查找ProseMirror编辑器（ChatGPT常用）
        input = document.querySelector('.ProseMirror');
        if (input) {
            console.log(`[${this.platform}] 通过ProseMirror找到输入框`);
            return input;
        }

        // 方法4: 通过data-id查找
        input = document.querySelector('[data-id="root"]');
        if (input) {
            console.log(`[${this.platform}] 通过data-id找到输入框`);
            return input;
        }

        // 方法5: 通过placeholder查找
        const textareas = document.querySelectorAll('textarea');
        for (const ta of textareas) {
            const placeholder = ta.placeholder || '';
            if (placeholder.toLowerCase().includes('message') ||
                placeholder.toLowerCase().includes('ask') ||
                placeholder.toLowerCase().includes('问')) {
                console.log(`[${this.platform}] 通过placeholder找到输入框`);
                return ta;
            }
        }

        // 方法6: 返回第一个可见的textarea
        for (const ta of textareas) {
            if (ta.offsetParent !== null && !ta.disabled) {
                console.log(`[${this.platform}] 使用第一个可见textarea`);
                return ta;
            }
        }

        // 方法7: 等待元素出现
        console.log(`[${this.platform}] 等待输入框出现...`);
        return await this.waitForElement('#prompt-textarea, textarea, div[contenteditable="true"]', 10000);
    }

    async clickSendButton(input) {
        // 尝试多种方式找到发送按钮
        const selectors = [
            'button[data-testid="send-button"]',
            'button[aria-label="Send prompt"]',
            'button[aria-label="发送"]',
            'form button[type="submit"]',
            'button svg[data-testid="send-icon"]',
        ];

        for (const selector of selectors) {
            const btn = document.querySelector(selector);
            if (btn) {
                const button = btn.closest('button') || btn;
                if (!button.disabled) {
                    console.log(`[${this.platform}] 找到发送按钮: ${selector}`);
                    button.click();
                    return true;
                }
            }
        }

        // 查找所有按钮，找到可能是发送按钮的
        const buttons = document.querySelectorAll('button');
        for (const btn of buttons) {
            const ariaLabel = btn.getAttribute('aria-label') || '';
            const testId = btn.getAttribute('data-testid') || '';
            if (ariaLabel.includes('Send') || ariaLabel.includes('发送') ||
                testId.includes('send')) {
                if (!btn.disabled) {
                    console.log(`[${this.platform}] 找到发送按钮（模糊匹配）`);
                    btn.click();
                    return true;
                }
            }
        }

        return false;
    }

    pressEnter(element) {
        const enterEvent = new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true
        });
        element.dispatchEvent(enterEvent);
    }

    async fillInput(element, text) {
        element.focus();
        await this.delay(300);

        // 判断是textarea还是contenteditable
        const isContentEditable = element.contentEditable === 'true' ||
                                   element.getAttribute('contenteditable') === 'true';

        if (isContentEditable) {
            // contenteditable元素（如div）
            console.log(`[${this.platform}] 使用contenteditable方式输入`);

            // 清空内容
            element.innerHTML = '';
            await this.delay(100);

            // 设置新内容
            element.innerHTML = `<p>${text}</p>`;

            // 触发事件
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new InputEvent('input', {
                bubbles: true,
                inputType: 'insertText',
                data: text
            }));
        } else {
            // 普通textarea
            console.log(`[${this.platform}] 使用textarea方式输入`);

            element.value = '';
            element.dispatchEvent(new Event('input', { bubbles: true }));
            await this.delay(100);

            // 设置新内容
            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
                window.HTMLTextAreaElement.prototype, 'value'
            )?.set;

            if (nativeInputValueSetter) {
                nativeInputValueSetter.call(element, text);
            } else {
                element.value = text;
            }

            // 触发事件
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            element.dispatchEvent(new InputEvent('input', {
                bubbles: true,
                inputType: 'insertText',
                data: text
            }));
        }

        await this.delay(500);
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
        const selectors = [
            '[data-message-author-role="assistant"]',
            '.markdown.prose',
            '.agent-turn .markdown',
            '[data-testid="assistant-message"]',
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
        const stopSelectors = [
            'button[aria-label="Stop generating"]',
            'button[data-testid="stop-button"]',
            'button[aria-label="停止生成"]',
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
const chatgptController = new ChatGPTController();
