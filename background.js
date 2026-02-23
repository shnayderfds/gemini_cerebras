// background.js

let currentAbortController = null;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === "translateText") {
        handleTranslation(message.text, sendResponse);
        return true;
    }

    if (message.action === "callLLM") {
        handleCallLLM(message, sendResponse);
        return true;
    }

    if (message.action === "abortLLM") {
        if (currentAbortController) {
            currentAbortController.abort();
            currentAbortController = null;
        }
        sendResponse({ success: true });
        return false;
    }
});

// ========================================================================
// UNIFIED LLM CORE
// ========================================================================

function normalizeOpenAICompatibleEndpoint(endpoint) {
    if (!endpoint || typeof endpoint !== 'string') return endpoint;
    let raw = endpoint.trim();
    if (!raw) return raw;

    // Common shorthand: localhost:11434/v1/chat/completions
    if (!/^https?:\/\//i.test(raw)) {
        raw = `http://${raw}`;
    }

    try {
        const parsed = new URL(raw);
        parsed.hash = '';

        const cleanPath = parsed.pathname.replace(/\/+$/, '');
        if (!cleanPath || cleanPath === '/') {
            parsed.pathname = '/v1/chat/completions';
            return parsed.toString();
        }

        // If user entered only API base (/v1), complete it to chat/completions.
        if (/\/v\d+(\.\d+)?$/i.test(cleanPath)) {
            parsed.pathname = `${cleanPath}/chat/completions`;
            return parsed.toString();
        }

        return parsed.toString();
    } catch {
        // Keep original value so we can surface a useful fetch error later.
        return endpoint.trim();
    }
}

async function callGeminiCore({ apiKey, model, systemPrompt, userMessage, imageBase64, temperature, signal }) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    let contents = [];
    if (systemPrompt) {
        contents.push({ role: "user", parts: [{ text: "System Instruction: " + systemPrompt }] });
        contents.push({ role: "model", parts: [{ text: "Understood. I will follow these instructions." }] });
    }
    const userPart = { role: "user", parts: [{ text: userMessage }] };
    if (imageBase64) {
        userPart.parts.push({ inline_data: { mime_type: "image/png", data: imageBase64 } });
    }
    contents.push(userPart);

    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents,
            generationConfig: { temperature: temperature }
        }),
        signal
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || "Gemini Error");
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

async function callOpenAICompatibleCore({ provider, apiKey, model, systemPrompt, userMessage, imageBase64, temperature, signal, customEndpoint }) {
    const normalizedEndpoint = provider === 'openai_compatible'
        ? normalizeOpenAICompatibleEndpoint(customEndpoint)
        : customEndpoint;

    const urls = {
        'openrouter': 'https://openrouter.ai/api/v1/chat/completions',
        'groq': 'https://api.groq.com/openai/v1/chat/completions',
        'hyperbolic': 'https://api.hyperbolic.xyz/v1/chat/completions',
        'cerebras': 'https://api.cerebras.ai/v1/chat/completions',
        'openai_compatible': normalizedEndpoint
    };
    const url = urls[provider];
    if (!url) throw new Error(`Unknown provider: ${provider}`);
    if (provider === 'openai_compatible' && !normalizedEndpoint) throw new Error(`Custom endpoint URL required for OpenAI Compatible provider`);

    let messages = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });

    if (imageBase64) {
        messages.push({
            role: "user",
            content: [
                { type: "text", text: userMessage },
                { type: "image_url", image_url: { url: `data:image/png;base64,${imageBase64}` } }
            ]
        });
    } else {
        messages.push({ role: "user", content: userMessage });
    }

    const headers = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
    };
    if (provider === 'openrouter') {
        headers['HTTP-Referer'] = 'https://gemini-context-agent';
        headers['X-Title'] = 'Gemini Context Agent';
    }

    const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            model,
            messages,
            temperature,
            max_tokens: 8192
        }),
        signal
    });
    const rawBody = await res.text();
    let data = null;
    try {
        data = rawBody ? JSON.parse(rawBody) : {};
    } catch {
        data = null;
    }

    if (!res.ok) {
        const baseError = data?.error?.message || data?.error?.code || data?.detail || null;
        if (baseError) {
            if (provider === 'openai_compatible' && /nothing here|not found/i.test(baseError)) {
                throw new Error(`${baseError}. Check endpoint URL; it should usually end with /v1/chat/completions`);
            }
            throw new Error(baseError);
        }

        if (provider === 'openai_compatible' && !data) {
            throw new Error(`Invalid endpoint response (HTTP ${res.status}). Check endpoint URL; it should usually end with /v1/chat/completions`);
        }

        throw new Error(`${provider} Error (${res.status})`);
    }

    if (!data || typeof data !== 'object') {
        if (provider === 'openai_compatible') {
            throw new Error(`Endpoint did not return JSON. Check endpoint URL; it should usually end with /v1/chat/completions`);
        }
        throw new Error(`${provider} returned an invalid response format`);
    }

    return data.choices?.[0]?.message?.content || "";
}

async function callLLMCore({ provider, apiKey, model, systemPrompt, userMessage, imageBase64, temperature = 0.3, signal, customEndpoint }) {
    if (!apiKey) throw new Error(`${provider} API Key missing`);

    if (provider === 'gemini') {
        return await callGeminiCore({ apiKey, model, systemPrompt, userMessage, imageBase64, temperature, signal });
    } else {
        return await callOpenAICompatibleCore({ provider, apiKey, model, systemPrompt, userMessage, imageBase64, temperature, signal, customEndpoint });
    }
}

// ========================================================================
// MESSAGE HANDLERS
// ========================================================================

async function handleCallLLM(message, sendResponse) {
    currentAbortController = new AbortController();
    const maxRetries = 3;
    let retryCount = 0;

    while (retryCount < maxRetries) {
        try {
            const result = await callLLMCore({
                provider: message.provider,
                apiKey: message.apiKey,
                model: message.model,
                systemPrompt: message.systemPrompt,
                userMessage: message.userMessage,
                imageBase64: message.imageBase64,
                temperature: message.temperature,
                signal: currentAbortController.signal,
                customEndpoint: message.customEndpoint
            });
            sendResponse({ success: true, result });
            return;
        } catch (err) {
            retryCount++;
            if (retryCount === maxRetries || err.name === 'AbortError') {
                if (err.name === 'AbortError') {
                    sendResponse({ success: false, error: 'Request stopped' });
                } else {
                    sendResponse({ success: false, error: err.message });
                }
                break;
            }
            // Exponential backoff
            await new Promise(resolve => setTimeout(resolve, Math.pow(2, retryCount) * 1000));
        }
    }
    currentAbortController = null;
}

async function handleTranslation(text, sendResponse) {
    const maxRetries = 2;
    let retryCount = 0;

    while (retryCount < maxRetries) {
        try {
            const data = await chrome.storage.local.get([
                'activeProvider',
                'geminiApiKey',
                'openRouterApiKey',
                'groqApiKey',
                'hyperbolicApiKey',
                'cerebrasApiKey',
                'openaiCompatibleApiKey',
                'openaiCompatibleEndpoint',
                'geminiModel',
                'openRouterModel',
                'groqModel',
                'hyperbolicModel',
                'cerebrasModel',
                'openaiCompatibleModel',
                'targetLanguage'
            ]);

            const targetLang = data.targetLanguage || 'Arabic';
            const prompt = `Translate the following text to ${targetLang}. Only provide the translation, no extra chatter.\n\nText: "${text}"`;

            const provider = data.activeProvider || 'gemini';
            const keys = { gemini: 'geminiApiKey', openrouter: 'openRouterApiKey', groq: 'groqApiKey', hyperbolic: 'hyperbolicApiKey', cerebras: 'cerebrasApiKey', openai_compatible: 'openaiCompatibleApiKey' };
            const models = { gemini: 'geminiModel', openrouter: 'openRouterModel', groq: 'groqModel', hyperbolic: 'hyperbolicModel', cerebras: 'cerebrasModel', openai_compatible: 'openaiCompatibleModel' };
            const defaults = { gemini: 'gemini-2.5-flash', openrouter: 'google/gemini-2.0-flash-exp:free', groq: 'llama-3.3-70b-versatile', hyperbolic: 'deepseek-ai/DeepSeek-V3-0324', cerebras: 'llama-3.3-70b', openai_compatible: 'local-model' };

            let apiKey = data[keys[provider]];
            if (!keys[provider]) {
                throw new Error(`Unknown provider: ${provider}`);
            }

            if (provider === 'openai_compatible') {
                if (!data.openaiCompatibleEndpoint) {
                    throw new Error(`OpenAI Compatible endpoint not configured`);
                }
                apiKey = apiKey || 'sk-local';
            }

            if (!apiKey) {
                throw new Error(`${provider} API key not configured`);
            }

            const translation = await callLLMCore({
                provider,
                apiKey,
                model: data[models[provider]] || defaults[provider],
                systemPrompt: null,
                userMessage: prompt,
                temperature: 0.7,
                customEndpoint: provider === 'openai_compatible' ? data.openaiCompatibleEndpoint : undefined
            });

            sendResponse({ success: true, translation: translation || "No translation found." });
            return;
        } catch (err) {
            retryCount++;
            if (retryCount === maxRetries) {
                sendResponse({ success: false, error: err.message });
                break;
            }
            // Simple retry with delay
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
}
