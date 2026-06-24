// AI多平台对比助手 - 后台脚本
// 负责任务调度、标签页管理、mimo API调用

class BackgroundService {
    constructor() {
        this.tasks = new Map(); // taskId -> TaskState
        this.tabPlatformMap = new Map(); // tabId -> { platform, taskId }
        this.pendingTabs = new Map(); // platform:taskId -> tabId (等待Content Script就绪)
        this.setupMessageListeners();
        this.setupTabListeners();
        console.log('[Background] 服务已启动');
    }

    setupMessageListeners() {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            const tabId = sender.tab?.id;
            console.log('[Background] 收到消息:', message.type, '来自标签页:', tabId);

            // 处理消息
            this.handleMessage(message, sender, tabId, sendResponse);

            // 返回true保持消息通道开启（异步响应）
            return true;
        });
    }

    async handleMessage(message, sender, tabId, sendResponse) {
        try {
            switch (message.type) {
                case 'START_COMPARE':
                    await this.handleStartCompare(message, sender);
                    sendResponse({ success: true });
                    break;

                case 'CONTENT_READY':
                    this.handleContentReady(tabId, message.platform);
                    sendResponse({ success: true });
                    break;

                case 'AI_RESPONSE':
                    console.log(`[Background] 收到AI_RESPONSE: platform=${message.platform}, content长度=${message.content?.length}`);
                    await this.handleAIResponse(tabId, message.platform, message.content);
                    sendResponse({ success: true });
                    break;

                case 'GET_TASK_STATUS':
                    sendResponse(this.getTaskStatus(message.taskId));
                    break;

                case 'CANCEL_TASK':
                    this.cancelTask(message.taskId);
                    sendResponse({ success: true });
                    break;

                default:
                    console.log('[Background] 未知消息类型:', message.type);
                    sendResponse({ success: true });
                    break;
            }
        } catch (error) {
            console.error('[Background] 处理消息出错:', error);
            sendResponse({ success: false, error: error.message });
        }
    }

    setupTabListeners() {
        chrome.tabs.onRemoved.addListener((tabId) => {
            if (this.tabPlatformMap.has(tabId)) {
                const { platform, taskId } = this.tabPlatformMap.get(tabId);
                console.log(`[Background] 标签页关闭: ${platform} (tabId: ${tabId})`);
                this.tabPlatformMap.delete(tabId);
            }
        });

        // 监听标签页URL变化
        chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
            if (changeInfo.status === 'complete' && this.tabPlatformMap.has(tabId)) {
                console.log(`[Background] 标签页加载完成: ${tab.url}`);
            }
        });
    }

    async handleStartCompare(message, sender) {
        const { question, platforms, taskId } = message;

        console.log(`[Background] ========== 开始对比任务 ==========`);
        console.log(`[Background] 任务ID: ${taskId}`);
        console.log(`[Background] 问题: ${question}`);
        console.log(`[Background] 平台: ${platforms.join(', ')}`);

        // 创建任务状态
        const task = {
            id: taskId,
            question,
            platforms,
            status: 'running',
            results: {},
            createdAt: Date.now()
        };

        this.tasks.set(taskId, task);

        // 初始化各平台状态
        for (const platform of platforms) {
            task.results[platform] = {
                status: 'pending',
                content: null,
                tabId: null
            };
        }

        // 通知Popup任务开始
        this.sendToPopup(taskId, {
            type: 'TASK_STARTED',
            taskId
        });

        // 逐个处理各平台（优先复用已打开的标签页）
        for (const platform of platforms) {
            try {
                await this.handlePlatform(platform, taskId);
                await this.delay(500);
            } catch (error) {
                console.error(`[Background] 处理 ${platform} 失败:`, error);
                task.results[platform].status = 'error';
                this.sendToPopup(taskId, {
                    type: 'PLATFORM_ERROR',
                    platform,
                    error: error.message
                });
            }
        }

        console.log(`[Background] 所有平台已处理`);
    }

    async handlePlatform(platform, taskId) {
        // 1. 检查是否有已打开的标签页
        const existingTab = await this.findExistingTab(platform);

        if (existingTab) {
            console.log(`[Background] 复用已打开的 ${platform} 标签页: tabId=${existingTab.id}`);

            // 更新映射
            this.tabPlatformMap.set(existingTab.id, { platform, taskId });

            // 更新任务状态
            const task = this.tasks.get(taskId);
            if (task) {
                task.results[platform].tabId = existingTab.id;
                task.results[platform].status = 'loading';
            }

            // 通知Popup
            this.sendToPopup(taskId, {
                type: 'PLATFORM_LOADING',
                platform,
                tabId: existingTab.id,
                reused: true
            });

            // 激活标签页
            await chrome.tabs.update(existingTab.id, { active: true });

            // 发送消息给Content Script，让它在现有会话中继续
            setTimeout(() => {
                chrome.tabs.sendMessage(existingTab.id, {
                    type: 'NEW_QUESTION',
                    question: this.tasks.get(taskId).question
                }).catch(error => {
                    console.error(`[Background] 发送消息失败:`, error);
                    // 如果发送失败，可能需要重新创建标签页
                    this.openPlatformTab(platform, taskId);
                });
            }, 500);

        } else {
            // 没有已打开的标签页，创建新的
            console.log(`[Background] 没有找到 ${platform} 的已打开标签页，创建新标签页`);
            await this.openPlatformTab(platform, taskId);
        }
    }

    async findExistingTab(platform) {
        const urlPatterns = {
            chatgpt: ['chatgpt.com'],
            gemini: ['gemini.google.com'],
            grok: ['grok.com'],
            deepseek: ['chat.deepseek.com']
        };

        const patterns = urlPatterns[platform];
        if (!patterns) return null;

        try {
            const tabs = await chrome.tabs.query({});

            for (const tab of tabs) {
                if (!tab.url) continue;

                for (const pattern of patterns) {
                    if (tab.url.includes(pattern)) {
                        // 检查标签页是否还有效（不是登录页面等）
                        if (this.isValidTab(tab, platform)) {
                            return tab;
                        }
                    }
                }
            }
        } catch (error) {
            console.error(`[Background] 查找标签页失败:`, error);
        }

        return null;
    }

    isValidTab(tab, platform) {
        const url = tab.url || '';

        // 检查是否是登录页面
        if (url.includes('sign_in') || url.includes('login')) {
            return false;
        }

        // 平台特定的检查
        switch (platform) {
            case 'chatgpt':
                return url.includes('chatgpt.com');
            case 'gemini':
                return url.includes('gemini.google.com/app');
            case 'grok':
                return url.includes('grok.com');
            case 'deepseek':
                return url.includes('chat.deepseek.com') && !url.includes('sign_in');
            default:
                return false;
        }
    }

    async openPlatformTab(platform, taskId) {
        const urls = {
            chatgpt: 'https://chatgpt.com/',
            gemini: 'https://gemini.google.com/app?hl=zh',
            grok: 'https://grok.com/',
            deepseek: 'https://chat.deepseek.com/'
        };

        const url = urls[platform];
        if (!url) {
            throw new Error(`未知平台: ${platform}`);
        }

        console.log(`[Background] 正在打开 ${platform}: ${url}`);

        const tab = await chrome.tabs.create({
            url,
            active: false
        });

        console.log(`[Background] ${platform} 标签页已创建: tabId=${tab.id}`);

        // 记录标签页映射
        this.tabPlatformMap.set(tab.id, { platform, taskId });
        this.pendingTabs.set(`${platform}:${taskId}`, tab.id);

        // 更新任务状态
        const task = this.tasks.get(taskId);
        if (task) {
            task.results[platform].tabId = tab.id;
            task.results[platform].status = 'loading';
        }

        // 通知Popup
        this.sendToPopup(taskId, {
            type: 'PLATFORM_LOADING',
            platform,
            tabId: tab.id
        });

        return tab;
    }

    handleContentReady(tabId, platform) {
        console.log(`[Background] Content Script 就绪: platform=${platform}, tabId=${tabId}`);

        // 查找对应的标签页映射
        let mapping = this.tabPlatformMap.get(tabId);

        if (!mapping) {
            // 尝试通过平台名称查找
            console.log(`[Background] 尝试通过平台名称查找映射: ${platform}`);

            for (const [tid, map] of this.tabPlatformMap.entries()) {
                if (map.platform === platform) {
                    mapping = map;
                    // 更新tabId
                    this.tabPlatformMap.delete(tid);
                    this.tabPlatformMap.set(tabId, mapping);
                    console.log(`[Background] 已更新标签页映射: ${platform} -> tabId=${tabId}`);
                    break;
                }
            }
        }

        if (!mapping) {
            console.warn(`[Background] 找不到标签页映射: tabId=${tabId}, platform=${platform}`);
            return;
        }

        const { taskId } = mapping;
        const task = this.tasks.get(taskId);

        if (!task) {
            console.warn(`[Background] 找不到任务: taskId=${taskId}`);
            return;
        }

        console.log(`[Background] 发送问题到 ${platform}`);

        // 发送问题给Content Script
        chrome.tabs.sendMessage(tabId, {
            type: 'SUBMIT_QUESTION',
            question: task.question
        }).catch(error => {
            console.error(`[Background] 发送消息失败:`, error);
        });
    }

    async handleAIResponse(tabId, platform, content) {
        console.log(`[Background] 收到AI回答: platform=${platform}, tabId=${tabId}, 长度=${content?.length}`);

        // 查找标签页映射
        let mapping = this.tabPlatformMap.get(tabId);

        if (!mapping) {
            // 尝试通过平台名称查找
            console.log(`[Background] 尝试通过平台名称查找映射: ${platform}`);

            for (const [tid, map] of this.tabPlatformMap.entries()) {
                if (map.platform === platform) {
                    mapping = map;
                    break;
                }
            }
        }

        if (!mapping) {
            console.warn(`[Background] 找不到标签页映射: tabId=${tabId}, platform=${platform}`);
            return;
        }

        const { taskId } = mapping;
        const task = this.tasks.get(taskId);

        if (!task) {
            console.warn(`[Background] 找不到任务: taskId=${taskId}`);
            return;
        }

        // 更新结果
        task.results[platform] = {
            ...task.results[platform],
            status: 'completed',
            content
        };

        console.log(`[Background] ${platform} 回答已保存`);

        // 通知Popup
        this.sendToPopup(taskId, {
            type: 'PLATFORM_RESULT',
            platform,
            content
        });

        // 检查是否所有平台都已完成
        const allDone = task.platforms.every(
            p => task.results[p]?.status === 'completed' ||
                 task.results[p]?.status === 'error'
        );

        console.log(`[Background] 所有平台完成状态: ${allDone}`);

        if (allDone) {
            await this.synthesizeResults(taskId);
        }
    }

    async synthesizeResults(taskId) {
        const task = this.tasks.get(taskId);
        if (!task) return;

        console.log('[Background] ========== 开始整合分析 ==========');

        // 通知Popup
        this.sendToPopup(taskId, {
            type: 'SYNTHESIZING'
        });

        // 获取API配置
        const config = await chrome.storage.local.get([
            'mimoApiKey',
            'mimoApiEndpoint',
            'mimoModel'
        ]);

        if (!config.mimoApiKey) {
            console.error('[Background] 未配置mimo API Key');
            this.sendToPopup(taskId, {
                type: 'TASK_ERROR',
                error: '请先配置mimo API Key'
            });
            return;
        }

        try {
            // 构建整合提示词
            const prompt = this.buildSynthesisPrompt(task);

            // 调用mimo API
            const synthesis = await this.callMimoAPI(
                config.mimoApiKey,
                config.mimoApiEndpoint || 'https://api.xiaomimimo.com/v1/chat/completions',
                config.mimoModel || 'mimo-v2.5-pro',
                prompt
            );

            task.synthesis = synthesis;
            task.status = 'completed';

            // 通知Popup
            this.sendToPopup(taskId, {
                type: 'SYNTHESIS_COMPLETE',
                content: synthesis
            });

            // 更新storage中的任务状态
            await chrome.storage.local.set({
                [`task_${taskId}`]: {
                    taskId,
                    question: task.question,
                    platforms: task.platforms,
                    status: 'completed',
                    results: task.results,
                    synthesis: task.synthesis,
                    lastUpdate: Date.now()
                }
            });

            console.log('[Background] 整合分析完成');

        } catch (error) {
            console.error('[Background] 整合分析失败:', error);
            this.sendToPopup(taskId, {
                type: 'TASK_ERROR',
                error: `整合分析失败: ${error.message}`
            });
        }
    }

    buildSynthesisPrompt(task) {
        const platformNames = {
            chatgpt: 'ChatGPT',
            gemini: 'Gemini',
            grok: 'Grok',
            deepseek: 'DeepSeek'
        };

        let prompt = `你是一个信息整合专家。用户提出了以下问题：

**问题**: ${task.question}

以下是不同AI平台的回答：

`;

        for (const platform of task.platforms) {
            const result = task.results[platform];
            if (result?.content) {
                prompt += `**${platformNames[platform]}的回答**:\n${result.content}\n\n`;
            }
        }

        prompt += `请完成以下任务：
1. **核心观点总结**：提取各平台的核心观点
2. **共识分析**：找出各平台一致认同的内容
3. **差异分析**：找出各平台回答的差异和矛盾之处
4. **综合结论**：基于所有信息给出最全面、准确的综合结论
5. **可信度评估**：评估各平台回答的可信度和质量

请用中文回答，格式清晰，使用Markdown格式。`;

        return prompt;
    }

    async callMimoAPI(apiKey, endpoint, model, prompt) {
        console.log('[Background] 调用mimo API');
        console.log('[Background] 端点:', endpoint);
        console.log('[Background] 模型:', model);

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'api-key': apiKey
            },
            body: JSON.stringify({
                model: model,
                messages: [
                    {
                        role: 'user',
                        content: prompt
                    }
                ],
                max_completion_tokens: 4096,
                temperature: 0.7
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error('[Background] API调用失败:', response.status, errorText);
            throw new Error(`API调用失败 (${response.status}): ${errorText}`);
        }

        const data = await response.json();

        if (!data.choices || data.choices.length === 0) {
            throw new Error('API返回空结果');
        }

        return data.choices[0].message.content;
    }

    sendToPopup(taskId, message) {
        console.log(`[Background] 发送到Popup: type=${message.type}, taskId=${taskId}`);

        // 存储到storage，Popup打开时可以读取
        this.saveToStorage(taskId, message);

        // 尝试直接发送（如果Popup打开的话）
        chrome.runtime.sendMessage({
            ...message,
            taskId
        }).then(() => {
            console.log(`[Background] 消息发送成功: ${message.type}`);
        }).catch((error) => {
            // Popup已关闭，这是正常的
            console.log(`[Background] Popup已关闭，消息已存储: ${message.type}`);
        });
    }

    async saveToStorage(taskId, message) {
        try {
            // 获取当前任务状态
            const task = this.tasks.get(taskId);
            if (!task) return;

            // 构建存储数据
            const storageData = {
                taskId,
                question: task.question,
                platforms: task.platforms,
                status: task.status,
                results: task.results,
                synthesis: task.synthesis,
                lastUpdate: Date.now(),
                lastMessage: message
            };

            // 保存到storage
            await chrome.storage.local.set({
                [`task_${taskId}`]: storageData,
                currentTaskId: taskId
            });

            console.log(`[Background] 任务状态已保存到storage`);
        } catch (error) {
            console.error('[Background] 保存到storage失败:', error);
        }
    }

    getTaskStatus(taskId) {
        const task = this.tasks.get(taskId);
        if (!task) return null;

        return {
            id: task.id,
            question: task.question,
            platforms: task.platforms,
            status: task.status,
            results: task.results,
            synthesis: task.synthesis
        };
    }

    cancelTask(taskId) {
        const task = this.tasks.get(taskId);
        if (!task) return;

        console.log(`[Background] 取消任务: ${taskId}`);

        for (const platform of task.platforms) {
            const tabId = task.results[platform]?.tabId;
            if (tabId) {
                chrome.tabs.remove(tabId).catch(() => {});
            }
        }

        this.tasks.delete(taskId);
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

// 初始化后台服务
const backgroundService = new BackgroundService();
