// AI多平台对比助手 - 设置页面逻辑

document.addEventListener('DOMContentLoaded', async () => {
    const apiKeyInput = document.getElementById('apiKey');
    const apiEndpointInput = document.getElementById('apiEndpoint');
    const modelSelect = document.getElementById('model');
    const saveBtn = document.getElementById('saveBtn');
    const status = document.getElementById('status');
    const testBtn = document.getElementById('testBtn');
    const testResult = document.getElementById('testResult');

    // 加载已保存的设置
    await loadSettings();

    // 保存按钮事件
    saveBtn.addEventListener('click', saveSettings);

    // 测试按钮事件
    testBtn.addEventListener('click', testConnection);

    // 加载设置
    async function loadSettings() {
        try {
            const settings = await chrome.storage.local.get([
                'mimoApiKey',
                'mimoApiEndpoint',
                'mimoModel',
                'enabledPlatforms'
            ]);

            if (settings.mimoApiKey) {
                apiKeyInput.value = settings.mimoApiKey;
            }

            if (settings.mimoApiEndpoint) {
                apiEndpointInput.value = settings.mimoApiEndpoint;
            } else {
                apiEndpointInput.value = 'https://api.xiaomimimo.com/v1/chat/completions';
            }

            if (settings.mimoModel) {
                modelSelect.value = settings.mimoModel;
            }

            if (settings.enabledPlatforms) {
                settings.enabledPlatforms.forEach(platform => {
                    const checkbox = document.getElementById(platform);
                    if (checkbox) {
                        checkbox.checked = true;
                    }
                });
            }
        } catch (error) {
            console.error('加载设置失败:', error);
        }
    }

    // 保存设置
    async function saveSettings() {
        const apiKey = apiKeyInput.value.trim();
        const apiEndpoint = apiEndpointInput.value.trim();
        const model = modelSelect.value;

        // 获取启用的平台
        const enabledPlatforms = Array.from(
            document.querySelectorAll('.platform-item input:checked')
        ).map(cb => cb.id);

        // 验证
        if (!apiKey) {
            showStatus('请输入 API Key', 'error');
            apiKeyInput.focus();
            return;
        }

        if (!apiKey.startsWith('sk-') && !apiKey.startsWith('tp-')) {
            showStatus('API Key 格式不正确，应以 sk- 或 tp- 开头', 'error');
            apiKeyInput.focus();
            return;
        }

        if (!apiEndpoint) {
            showStatus('请输入 API 端点', 'error');
            apiEndpointInput.focus();
            return;
        }

        try {
            await chrome.storage.local.set({
                mimoApiKey: apiKey,
                mimoApiEndpoint: apiEndpoint,
                mimoModel: model,
                enabledPlatforms: enabledPlatforms
            });

            showStatus('✅ 设置已保存！', 'success');
        } catch (error) {
            showStatus('保存失败: ' + error.message, 'error');
        }
    }

    // 测试连接
    async function testConnection() {
        const apiKey = apiKeyInput.value.trim();
        const apiEndpoint = apiEndpointInput.value.trim();
        const model = modelSelect.value;

        if (!apiKey) {
            showTestResult('请先输入 API Key', 'error');
            apiKeyInput.focus();
            return;
        }

        if (!apiEndpoint) {
            showTestResult('请先输入 API 端点', 'error');
            apiEndpointInput.focus();
            return;
        }

        // 禁用测试按钮
        testBtn.disabled = true;
        testBtn.textContent = '测试中...';
        testResult.style.display = 'none';

        try {
            const response = await fetch(apiEndpoint, {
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
                            content: '你好，请回复"连接成功"'
                        }
                    ],
                    max_completion_tokens: 50
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`HTTP ${response.status}: ${errorText}`);
            }

            const data = await response.json();

            if (data.choices && data.choices.length > 0) {
                const reply = data.choices[0].message.content;
                showTestResult(`✅ 连接成功！模型回复: "${reply}"`, 'success');
            } else {
                throw new Error('API 返回空结果');
            }
        } catch (error) {
            showTestResult(`❌ 连接失败: ${error.message}`, 'error');
        } finally {
            testBtn.disabled = false;
            testBtn.textContent = '测试连接';
        }
    }

    // 显示状态
    function showStatus(message, type) {
        status.textContent = message;
        status.className = `status ${type}`;

        // 3秒后自动隐藏
        setTimeout(() => {
            status.className = 'status';
        }, 5000);
    }

    // 显示测试结果
    function showTestResult(message, type) {
        testResult.textContent = message;
        testResult.className = `test-result ${type}`;
    }
});
