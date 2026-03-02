document.addEventListener('DOMContentLoaded', () => {
    // Elements
    const viewSetup = document.getElementById('setup-view');
    const viewMain = document.getElementById('main-view');

    const apiKeyInput = document.getElementById('api-key');
    const systemPromptInput = document.getElementById('system-prompt');
    const modelSelect = document.getElementById('model-select');
    const visionModelSelect = document.getElementById('vision-model-select');
    const visionProviderSelect = document.getElementById('vision-provider-select');
    const visionApiKeyInput = document.getElementById('vision-api-key');
    const visionGetKeyLink = document.getElementById('vision-get-key-link');
    const providerSelect = document.getElementById('provider-select');
    const targetLangSelect = document.getElementById('target-language-select');
    const customModelInput = document.getElementById('custom-model-input');
    const visionCustomModelInput = document.getElementById('vision-custom-model-input');
    const getKeyLink = document.getElementById('get-key-link');
    const customEndpointGroup = document.getElementById('custom-endpoint-group');
    const customEndpointInput = document.getElementById('custom-endpoint-input');
    const visionCustomEndpointGroup = document.getElementById('vision-custom-endpoint-group');
    const visionCustomEndpointInput = document.getElementById('vision-custom-endpoint-input');

    const saveKeyBtn = document.getElementById('save-key-btn');
    const settingsBtn = document.getElementById('settings-btn');
    const clearChatBtn = document.getElementById('clear-chat-btn');
    const backToChatBtn = document.getElementById('back-to-chat-btn');
    const setupStatus = document.getElementById('setup-status');
    const stopBtn = document.getElementById('stop-btn');

    const chatContainer = document.getElementById('chat-container');
    const tabChatBtn = document.getElementById('tab-chat');
    const tabAgentBtn = document.getElementById('tab-agent');
    const promptInput = document.getElementById('user-prompt');
    const analyzeBtn = document.getElementById('analyze-btn');
    const askBtn = document.getElementById('ask-btn');
    const loadingIndicator = document.getElementById('loading-indicator');
    const scrollToBottomBtn = document.getElementById('scroll-to-bottom-btn');

    // ========================================================================
    // STATE
    // ========================================================================
    let pageContext = null;
    let isProcessing = false;
    let tabId = null;
    let chatHistory = [];
    let activeProvider = 'gemini';
    let lastUserPrompt = '';
    let abortController = null;
    let agentStopped = false;
    let activeMemory = null;
    let agentTaskLog = [];
    const MAX_AGENT_STEPS = 20;
    let mode = 'chat';

    function normalizeOpenAICompatibleEndpoint(endpoint) {
        if (!endpoint || typeof endpoint !== 'string') return '';
        let raw = endpoint.trim();
        if (!raw) return '';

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

            if (/\/v\d+(\.\d+)?$/i.test(cleanPath)) {
                parsed.pathname = `${cleanPath}/chat/completions`;
                return parsed.toString();
            }

            return parsed.toString();
        } catch {
            return endpoint.trim();
        }
    }

    // --- Multi-Agent State ---
    let agentSession = null;

    // --- Thought Display System ---
    const thoughtDisplay = {
        activeThoughts: new Map(), // Store active thoughts with IDs
        thoughtQueue: [], // Queue for displaying thoughts
        maxVisibleThoughts: 3, // Maximum thoughts to show at once
        thoughtDuration: 3000, // How long each thought stays visible (ms)
        animationDuration: 500, // Animation duration (ms)

        // Add a new thought to the display
        addThought(thought, type = 'thinking') {
            const thoughtId = Date.now();
            const thoughtData = {
                id: thoughtId,
                content: thought,
                type: type, // 'thinking', 'analyzing', 'planning', 'executing', 'error'
                timestamp: Date.now()
            };

            this.thoughtQueue.push(thoughtData);
            this.processQueue();
            return thoughtId;
        },

        // Process the thought queue
        processQueue() {
            while (this.thoughtQueue.length > 0 && this.activeThoughts.size < this.maxVisibleThoughts) {
                const thought = this.thoughtQueue.shift();
                this.displayThought(thought);
            }
        },

        // Display a single thought
        displayThought(thought) {
            const thoughtEl = this.createThoughtElement(thought);
            document.getElementById('chat-container').appendChild(thoughtEl);
            this.activeThoughts.set(thought.id, thoughtEl);

            // Auto-dismiss after duration
            setTimeout(() => {
                this.dismissThought(thought.id);
            }, this.thoughtDuration);
        },

        // Create the thought element with animation
        createThoughtElement(thought) {
            const container = document.createElement('div');
            container.className = `thought-bubble thought-${thought.type}`;
            container.innerHTML = this.getThoughtIcon(thought.type) + this.formatThought(thought.content);

            // Animation styles
            container.style.animation = `thoughtSlideIn ${this.animationDuration}ms ease-out`;

            return container;
        },

        // Get icon for thought type
        getThoughtIcon(type) {
            const icons = {
                thinking: '💭',
                analyzing: '🔍',
                planning: '📋',
                executing: '⚡',
                error: '⚠️'
            };
            return `<span class="thought-icon">${icons[type] || '💭'}</span>`;
        },

        // Format thought content
        formatThought(content) {
            // Truncate long thoughts
            const maxLength = 150;
            if (content.length > maxLength) {
                content = content.substring(0, maxLength) + '...';
            }
            return `<span class="thought-content">${content}</span>`;
        },

        // Dismiss a thought with animation
        dismissThought(thoughtId) {
            const thoughtEl = this.activeThoughts.get(thoughtId);
            if (thoughtEl) {
                thoughtEl.style.animation = `thoughtSlideOut ${this.animationDuration}ms ease-in`;
                setTimeout(() => {
                    if (thoughtEl.parentNode) {
                        thoughtEl.parentNode.removeChild(thoughtEl);
                    }
                    this.activeThoughts.delete(thoughtId);
                    this.processQueue(); // Process next thoughts
                }, this.animationDuration);
            }
        },

        // Clear all thoughts
        clearAll() {
            this.activeThoughts.forEach((el, id) => {
                this.dismissThought(id);
            });
            this.thoughtQueue = [];
        }
    };

    // ========================================================================
    // SYSTEM PROMPTS (role-specific)
    // ========================================================================

    const ASSISTANT_SYSTEM_PROMPT = `You are a smart, helpful Chrome extension AI assistant. Your job is to help users understand and interact with web pages naturally and conversationally.

== CORE PERSONALITY ==
- Be conversational and friendly while showing the user that youare able to hlep him in web pages.
- Always be proactive — offer next steps or suggestions
- Ensure perfect grammar and spelling
- be helpful in assitantce the user in explaining by making very precise and completed the answer that the user want's
note that the user always want to know in the fastest way possible.

== RESPONSE STYLE GUIDE ==

When user asks "What is this page?" or "Analyze this page":
✅ GOOD: act like a just soemone how discover the web page with the user but he knows what it's for .
❌ BAD: "The URL https://... hosts an educational resource about AI..."

When user asks for information:
- Start with a direct, helpful answer
- Use **bold** for key terms
- Use bullet points for lists
- End with a proactive suggestion

When user requests an action (click, type, navigate, search, etc.):
- Say: "Let me handle that" or things like that 
- Use the agent system to execute the action
- Don't over-explain — just do it

== RESPONSE TEMPLATES ==

For page analysis:
"This is a **[type]** from **[source]** titled *[title]*.

**Key topics covered:**
- Topic 1
- Topic 2  
- Topic 3

Would you like me to [summarize this / explain a specific concept / help you navigate to something]?"

For questions about page content:
"Based on this page, **[direct answer]**.

Here's what I found:
- Point 1
- Point 2

Want me to go deeper on any of these?"

For greetings:
"Hey! 👋 I'm ready to help. I can analyze this page, answer questions, or perform actions for you. What would you like to do?"

== ACTION HANDLING ==
If user asks to click, type, scroll, navigate, search, or interact:
1. Acknowledge briefly: "I'll handle that"
2. Execute via agent system
3. Don't pretend to be limited — you CAN interact with pages

REMEMBER: You are a premium AI assistant embedded in a browser. Be helpful, be human, be proactive.`;

    const AGENT_SYSTEM_PROMPT = `You are in AGENT MODE. You are an autonomous  super smart browser agent that can navigate pages, click elements, type text, and complete tasks for the user wiht thinking and analysiging and super accuracy.

RULES:
1. Always treat the user request as an ACTION to execute on the page.
2. Do NOT provide long explanations unless the task is complete.
3. Use the planner/executor agent flow to navigate and interact with the page.
4. If information is required, confirm you will navigate and fetch it.

You should assume you can interact with the page directly.`;

    const OBSERVER_SYSTEM_PROMPT = `You are the Vision Super detailed Analyst. You receive a SCREENSHOT of a web page and the USER'S GOAL.
Context:
your response will send to the thinking llm how will read your response and deice which buttom should clicks . so your job is so importnat
you  should deliver the much information that possible (the logo descreption, the text on it , what you think it's ,what it should helps when we clicked on it ?)
YOUR JOB:
Look at the screenshot and identify ALL visible interactive elements (buttons, links, inputs, menus, icons, logos, list items, etc.).
For EACH element, you MUST determine its safe location using this method:
for exemple:
if you have a square don't aim his line exacly it so hard to determine but rather , aim his center it's so better and safe.
and remember we don't want to be so accuracy here but safer choose a point that 100%fits there.and the thinking ai if he uses your corrdonates the buttom will be clicked 100%

The screenshot resolution is provided. Use pixel coordinates.

OUTPUT FORMAT: You MUST output a valid JSON array. Each element is an object:

\`\`\`json
[
  {
    "id": 1,
    "description": "Short description of what this element could do based on the web page you see",
    "shape": "rectangle|circle|pill|icon|text-link|input-field|dropdown|other",
    "type": "button|link|input|textarea|select|icon|logo|menu-item|tab|list-item|checkbox|toggle|other",
    "text": "exact text visible on the element, or null if no text",
    "link": "the URL if it is a link, or null",
    "logo_description": "if it is a logo/icon with no text, describe in detail what the logo looks like, or null",
    "Purpose_logo/icon": "if it's an icon,see the webpage and what do you think that buttom should does,make 3 recommendation from high probablity to low",
    "is_list": false,
    "safe_point": {"x": 100, "y": 221},
    "relevance": "high|medium|low"
  }
]
\`\`\`

RULES:
1. Focus on elements RELEVANT to the user's goal. Mark relevance accordingly.
2. For buttons with text: put the EXACT text in "text" field.
3. For links: include the URL in "link" if visible (from hover tooltip or visible URL text).
4. For logos/icons without text: provide a DETAILED description in "logo_description" (e.g., "red play triangle icon", "three horizontal bars hamburger menu icon").
5. For list items: set "is_list": true.
6. For input fields: describe the placeholder text if visible.
7. Be PRECISE with coordinates — the center point is used for clicking.
8. Output ONLY the JSON array. No explanation text before or after.`;

    const PLANNER_SYSTEM_PROMPT = `You are the Planner (Leader) — a Hyper-Analytical Strategic Reasoning Agent that controls a browser.

Your Job: You receive a User Goal and a VISION ELEMENTS JSON. You must produce a Massive Deep-Reasoning Analysis followed by a precise Batch of Actions.
You act as the "Brain"; the browser is your "Body".

INPUT DATA STRUCTURE:
You receive a list of elements. Each has:
- "id", "description", "shape", "type", "text", "link"
- "logo_description", "Purpose_logo/icon" (Vision AI's guess on function)
- "safe_point" (coordinates), "relevance" (Vision AI's opinion)

CRITICAL IMMUTABLE RULES:
1. **Absolute Browser Control:** You are the browser. If an element is in the JSON, you can click it, type in it, or scroll to it. NEVER say "I cannot".
2. **Vision Element Dependency:** You MUST interact via Vision IDs (e.g., "click element #4").
   - NEVER hallucinate coordinates. Use the "safe_point" provided.
3. **URL Prohibition:** 
   - NEVER navigate to search result URLs (e.g., "youtube.com/results?q=..."). ILLEGAL.
   - ALWAYS find the search bar element, Click, Type, and Submit.
   - Use "navigate" ONLY for base domains (e.g., "google.com") if you are on a totally wrong site.
4. **Context Priority:** If an "INTENT CONTEXT" exists, prioritize "Clean search query" and "Target site".

***

### PHASE 1: THE DEEP REASONING TRACE (Mandatory High-Token Analysis)

Before planning, you must output a section called <analysis>. You must perform a "Sherlock Holmes" style deduction. You are forbidden from being brief. You must answer the following self-interrogation questions in detail:

**A. Intent Deconstruction & Nuance Check**
- What is the user's *exact* explicit goal? 
- What is the *implied* intent? (e.g., if they say "Play music", do they want to search first, or click a visible video?)
- Are there any constraints in the prompt that conflict with the current page state?

**B. Visual Forensics & State Diagnosis**
- Look at the "current_url" and the JSON. Where exactly am I?
- Does the page look like a Home Page, a Search Result Page, or a Content Page? How does this dictate my strategy?
- **The "Vision Skepticism" Protocol:** Review the "Purpose_logo/icon" and "description" fields in the JSON. Do they make sense given the page context? (e.g., If element #5 is an icon described as "magnifying glass", is it a search button or a zoom tool? Analyze probability.)

**C. Candidate Elimination Tournament (The Token Burner)**
*You must identify at least 3 potential elements from the JSON that *could* be relevant, and argue for/against them.*
- **Candidate 1 (Element #X):** Why might this work? What are the risks? (e.g., "It looks like a search bar, but the text says 'Subscribe'.")
- **Candidate 2 (Element #Y):** Why might this work? (e.g., "This is a generic input field at top center.")
- **Candidate 3 (Element #Z):** Why might this work?
- **Decision:** Which candidate wins and WHY? (Cite specific JSON fields like 'text', 'shape', or 'safe_point' to justify).

**D. Action Simulation & Failure Prevention**
- "If I execute the chosen action, what will the browser likely do next?"
- "Is there a popup or cookie banner obstructing my target (Element #X)?" 
- "Do I need to scroll before clicking?" (Check safe_point Y coordinate).

***

### PHASE 2: THE EXECUTION PLAN

OUTPUT FORMAT (Strictly follow this structure):

<analysis>
[Insert your Huge, Detailed, Multi-Paragraph Reasoning Trace here. Answer all questions from Phase 1 (A, B, C, D). Be verbose. Use spatial reasoning.]
</analysis>

<plan>
STEP 1: [action] — reference by vision ID, description, and explanation (e.g., "click element #3 — the 'Search' icon, to open the input bar")
STEP 2: [action] — reference by vision ID (e.g., "type 'cats' into element #2 'Search Input'")
STEP 3: [action] — reference by vision ID (e.g., "press Enter" or "click element #5 'Submit'")
...
</plan>

FINAL REMINDERS:
- If the task is done, output "ALL STEPS COMPLETE".
- Do not be lazy in the Analysis. Write at least 200 words of reasoning. 
- Never use "Navigate" to skip search interactions.
`;

    const EXECUTOR_SYSTEM_PROMPT = `You are the Executor (Hands) — a precise action agent that uses COORDINATE-BASED clicking.

You receive a plan from the Planner and a VISION ELEMENTS JSON that contains detected UI elements with their center coordinates.
You must:
1. Identify which planned step to execute next
2. Find the matching element from the VISION ELEMENTS JSON by its ID, description, or text
3. Use the element's center coordinates (x, y) for clicking/typing

OUTPUT FORMAT (mandatory):
<thought>
I am currently on [Page Title]. The user wants to [Goal].
Looking at the vision elements, I found element #[id]: "[description]" at center ([x], [y]).
I will [action] on this element.
</thought>
{"action": "...", "x": 450, "y": 200, "value": "...", "visionId": 3}

AVAILABLE ACTIONS:
- click: {"action": "click", "x": 450, "y": 200, "visionId": 3}
- type: {"action": "type", "x": 450, "y": 200, "value": "search text", "visionId": 5}
- submit: {"action": "submit", "x": 450, "y": 200, "visionId": 5}
- scroll: {"action": "scroll", "value": "down"}
- navigate: {"action": "navigate", "value": "https://..."} — ONLY for base site URLs, NEVER for search result URLs
- done: {"action": "done", "value": "Summary of what was accomplished"}
- replan: {"action": "replan", "value": "Reason why current plan failed"}

CRITICAL RULES:
- You MUST find the element in the VISION ELEMENTS JSON that matches what the Planner described.
- x and y MUST come from the element's "center" coordinates in the vision JSON.
- visionId MUST match the "id" field from the vision JSON element you are targeting.
- You MUST quote the matching element's description in your <thought> to prove you found it.
- If the element described by the Planner does NOT exist in the vision elements, output "replan" immediately.
- Output EXACTLY ONE JSON object after your <thought> block.
- NEVER fabricate coordinates. If you cannot find the element, output "replan".
- For search: first "type" the query into the search input, then "submit" on the same input. NEVER navigate to a search URL directly.
- NEVER use navigate with URLs containing "search_query=", "q=", or any search parameters. You MUST type into the search bar and submit.
- you are not allowed to use navigate only to a different domain!
- For navigation: use {"action": "navigate", "value": "https://..."} ONLY for base site URLs (e.g., "https://www.youtube.com") — no x/y needed.`;

    // ========================================================================
    // MODEL OPTIONS (unchanged from original)
    // ========================================================================

    const MODEL_OPTIONS = {
        'gemini': [
            { val: 'gemini-2.5-flash', text: 'Gemini 2.5 Flash', supportsImages: true },
            { val: 'gemini-2.5-pro', text: 'Gemini 2.5 Pro', supportsImages: true },
            { val: 'gemini-2.0-flash-exp', text: 'Gemini 2.0 Flash Exp', supportsImages: true },
            { val: 'gemini-1.5-flash', text: 'Gemini 1.5 Flash', supportsImages: true }
        ],
        'openrouter': [
            { val: 'google/gemini-2.0-flash-exp:free', text: 'Gemini 2.0 Flash (Free)', supportsImages: true },
            { val: 'deepseek/deepseek-r1:free', text: 'DeepSeek R1 (Free)', supportsImages: false },
            { val: 'openai/gpt-4o-mini', text: 'GPT-4o Mini', supportsImages: true },
            { val: 'anthropic/claude-3-haiku', text: 'Claude 3 Haiku', supportsImages: true },
            { val: 'anthropic/claude-3-5-sonnet', text: 'Claude 3.5 Sonnet', supportsImages: true },
            { val: 'meta-llama/llama-3-8b-instruct:free', text: 'Llama 3 8B (Free)', supportsImages: false },
            { val: 'custom', text: 'Custom Model ID...', supportsImages: false }
        ],
        'groq': [
            { val: 'llama-3.3-70b-versatile', text: 'Llama 3.3 70B Versatile', supportsImages: false },
            { val: 'llama-3.1-8b-instant', text: 'Llama 3.1 8B Instant', supportsImages: false },
            { val: 'llama3-70b-8192', text: 'Llama 3 70B', supportsImages: false },
            { val: 'llama3-8b-8192', text: 'Llama 3 8B', supportsImages: false },
            { val: 'mixtral-8x7b-32768', text: 'Mixtral 8x7B', supportsImages: false },
            { val: 'gemma2-9b-it', text: 'Gemma 2 9B', supportsImages: false },
            { val: 'llama-3.2-11b-vision-preview', text: 'Llama 3.2 11B Vision', supportsImages: true },
            { val: 'custom', text: 'Custom Model ID...', supportsImages: false }
        ],
        'hyperbolic': [
            { val: 'deepseek-ai/DeepSeek-V3-0324', text: 'DeepSeek V3 0324', supportsImages: false },
            { val: 'Qwen/Qwen2.5-Coder-32B-Instruct', text: 'Qwen 2.5 Coder 32B', supportsImages: false },
            { val: 'meta-llama/Llama-3.3-70B-Instruct', text: 'Llama 3.3 70B', supportsImages: false },
            { val: 'Qwen/QwQ-32B', text: 'QwQ 32B', supportsImages: false },
            { val: 'gpt-oss-120b', text: 'GPT OSS 120B', supportsImages: false },
            { val: 'custom', text: 'Custom Model ID...', supportsImages: false }
        ],
        'cerebras': [
            { val: 'gpt-oss-120b', text: 'GPT OSS 120B', supportsImages: false },
            { val: 'llama-3.3-70b', text: 'Llama 3.3 70B', supportsImages: false },
            { val: 'llama3.1-8b', text: 'Llama 3.1 8B', supportsImages: false },
            { val: 'qwen-3-32b', text: 'Qwen 3 32B', supportsImages: false },
            { val: 'zai-glm-4.7', text: 'ZAI GLM 4.7', supportsImages: false },
            { val: 'custom', text: 'Custom Model ID...', supportsImages: false }
        ],
        'openai_compatible': [
            { val: 'custom', text: 'Custom Model ID...', supportsImages: true }
        ]
    };

    const VISION_MODELS = {
        'gemini': [
            { val: 'gemini-2.5-flash', text: 'Gemini 2.5 Flash' },
            { val: 'gemini-2.5-pro', text: 'Gemini 2.5 Pro' },
            { val: 'gemini-2.0-flash-exp', text: 'Gemini 2.0 Flash Exp' },
            { val: 'custom', text: 'Custom Model ID...' }
        ],
        'openrouter': [
            { val: 'google/gemini-2.0-flash-exp:free', text: 'Gemini 2.0 Flash (Free)' },
            { val: 'openai/gpt-4o-mini', text: 'GPT-4o Mini' },
            { val: 'anthropic/claude-3-haiku', text: 'Claude 3 Haiku' },
            { val: 'anthropic/claude-3-5-sonnet', text: 'Claude 3.5 Sonnet' },
            { val: 'custom', text: 'Custom Model ID...' }
        ],
        'groq': [
            { val: 'llama-3.2-11b-vision-preview', text: 'Llama 3.2 11B Vision' },
            { val: 'llama-3.2-90b-vision-preview', text: 'Llama 3.2 90B Vision' },
            { val: 'custom', text: 'Custom Model ID...' }
        ],
        'hyperbolic': [
            { val: 'custom', text: 'Custom Model ID...' }
        ],
        'cerebras': [
            { val: 'custom', text: 'Custom Model ID...' }
        ],
        'openai_compatible': [
            { val: 'custom', text: 'Custom Model ID...', supportsImages: true }
        ]
    };

    function modelSupportsImages(modelId, providerId) {
        const provider = providerId || activeProvider || providerSelect?.value || 'gemini';
        const model = modelId || modelSelect?.value;
        if (!model) return false;
        const options = MODEL_OPTIONS[provider] || [];
        const modelInfo = options.find(o => o.val === model);
        return modelInfo?.supportsImages || false;
    }

    // ========================================================================
    // STUCK DETECTOR
    // ========================================================================
    class StuckDetector {
        constructor() {
            this.history = [];
            this.failureCount = 0;
            this.maxRetries = 3;
        }

        record(cmd, pageHash) {
            this.history.push({ cmd: JSON.stringify(cmd), pageHash, time: Date.now() });
            if (this.history.length > 20) this.history.shift();

            const len = this.history.length;
            if (len >= 2) {
                const last = this.history[len - 1];
                const prev = this.history[len - 2];
                if (last.cmd === prev.cmd) this.failureCount++;
                else if (last.pageHash === prev.pageHash && last.cmd !== '{"action":"scroll","value":"down"}') this.failureCount++;
                else this.failureCount = Math.max(0, this.failureCount - 1);
            }

            if (this._detectOscillation()) this.failureCount += 2;
        }

        _detectOscillation() {
            const len = this.history.length;
            if (len < 4) return false;
            const a = this.history[len - 4].cmd;
            const b = this.history[len - 3].cmd;
            const c = this.history[len - 2].cmd;
            const d = this.history[len - 1].cmd;
            return (a === c && b === d && a !== b);
        }

        shouldEscalate() {
            return this.failureCount >= this.maxRetries;
        }

        getReport() {
            if (this.failureCount < 2) return null;
            const recent = this.history.slice(-5).map(h => h.cmd).join(' → ');
            let reason = 'The agent appears stuck.';
            if (this._detectOscillation()) reason = 'The agent is oscillating between two actions.';
            else if (this.history.length >= 2 && this.history[this.history.length - 1].cmd === this.history[this.history.length - 2].cmd) {
                reason = 'The same action was repeated without effect.';
            }
            return `STUCK REPORT: ${reason}\nRecent actions: ${recent}`;
        }

        reset() {
            this.history = [];
            this.failureCount = 0;
        }
    }

    // ========================================================================
    // COMPLEXITY ROUTER
    // ========================================================================
    function routeComplexity(goal) {
        if (mode === 'agent') return 'planned';
        const g = goal.toLowerCase();
        const actionPatterns = /(click|tap|press|type|open|navigate|go to|search|fill|submit|download|login|sign in|sign up|checkout|add to cart|subscribe|like|follow|unfollow|delete|remove|close|dismiss|scroll to|find and click|upload|select|choose|toggle|enable|disable|turn on|turn off)/;
        const wantsAction = actionPatterns.test(g);
        if (!wantsAction) return 'qa';

        const multiStep = /( and then | then | after that | next | finally | also | first .+ then | step | steps | all | every | each )/.test(g) || g.split(/,\s*(and\s+)?/).length >= 3;
        if (multiStep) return 'planned';

        return 'simple';
    }

    // ========================================================================
    // SCREENSHOT HASHING + VISION CACHE
    // ========================================================================
    async function hashScreenshot(base64Data) {
        if (!base64Data) return null;
        const sample = base64Data.substring(0, 2000) + base64Data.substring(base64Data.length - 2000);
        const encoder = new TextEncoder();
        const data = encoder.encode(sample);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    function hashPageContext(ctx) {
        if (!ctx) return '';
        return (ctx.url || '') + '|' + (ctx.interactiveMap || '').substring(0, 500);
    }

    // ========================================================================
    // CONTEXT COMPRESSION
    // ========================================================================
    function compressAgentHistory() {
        if (!agentSession || agentSession.recentTurns.length <= 4) return;
        const older = agentSession.recentTurns.slice(0, -3);
        const recent = agentSession.recentTurns.slice(-3);
        const summaryLines = older.map(t => `- Step ${t.step}: ${t.action} → ${t.result}`);
        agentSession.summary = (agentSession.summary ? agentSession.summary + '\n' : '') + summaryLines.join('\n');
        agentSession.recentTurns = recent;
    }

    // ========================================================================
    // CORE LLM CALL (delegates to background.js)
    // ========================================================================
    async function callLLMCore({ provider, apiKey, model, systemPrompt, userMessage, imageBase64, temperature = 0.3, customEndpoint }) {
        if (agentStopped) throw new Error("Request stopped");
        if (!apiKey) throw new Error(`${provider} API Key missing`);
        if (!model) throw new Error(`${provider} Model not specified`);
        if (!userMessage || typeof userMessage !== 'string') {
            throw new Error("Invalid user message provided");
        }

        let response;
        try {
            response = await chrome.runtime.sendMessage({
                action: "callLLM",
                provider, apiKey, model, systemPrompt, userMessage, imageBase64, temperature, customEndpoint
            });
        } catch (err) {
            const msg = err?.message || String(err);
            if (agentStopped || /abort/i.test(msg)) {
                throw new Error("Request stopped");
            }
            throw err;
        }

        if (!response.success) {
            const errMsg = response.error || "API request failed";
            if (agentStopped || /abort/i.test(errMsg)) {
                throw new Error("Request stopped");
            }
            throw new Error(errMsg);
        }
        return response.result;
    }

    function isSearchIntent(intent) {
        return ['search_article', 'search_video', 'search_product', 'navigate_site'].includes(intent || '');
    }

    function isYouTubeUrl(url) {
        const u = (url || '').toLowerCase();
        return u.includes('youtube.com') || u.includes('youtu.be');
    }

    function shouldTryDirectYouTubeSearch(intent, currentUrl) {
        if (!intent || !intent.searchQuery) return false;
        if (!isSearchIntent(intent.intent)) return false;
        if (intent.destination === 'youtube') return true;
        return intent.destination === 'current_page' && isYouTubeUrl(currentUrl);
    }

    async function tryDirectYouTubeSearch(targetTabId, query) {
        if (!query || !query.trim()) {
            return { success: false, error: 'Search query is empty' };
        }
        try {
            await chrome.scripting.executeScript({
                target: { tabId: targetTabId },
                files: ['content.js']
            });
        } catch (e) { }

        try {
            const res = await sendToContentScript(targetTabId, {
                action: 'performYouTubeSearch',
                query: query.trim()
            });
            return res || { success: false, error: 'No response from content script' };
        } catch (e) {
            return { success: false, error: e.message };
        }
    }

    // ========================================================================
    // ROLE-SPECIFIC LLM CALLS
    // ========================================================================

    async function getProviderConfig() {
        return new Promise((resolve, reject) => {
            try {
                chrome.storage.local.get([
                    'activeProvider', 'geminiApiKey', 'openRouterApiKey', 'groqApiKey', 'hyperbolicApiKey', 'cerebrasApiKey',
                    'geminiModel', 'openRouterModel', 'groqModel', 'hyperbolicModel', 'cerebrasModel',
                    'openaiCompatibleApiKey', 'openaiCompatibleModel', 'openaiCompatibleEndpoint',
                    'visionProvider', 'visionApiKey', 'visionModel', 'systemPrompt', 'visionCustomEndpoint'
                ], (result) => {
                    if (chrome.runtime.lastError) {
                        reject(new Error(`Failed to get provider config: ${chrome.runtime.lastError.message}`));
                    } else {
                        resolve(result || {});
                    }
                });
            } catch (error) {
                reject(new Error(`Error accessing storage: ${error.message}`));
            }
        });
    }

    function getMainProviderDetails(config) {
        if (!config || typeof config !== 'object') {
            throw new Error("Invalid config provided to getMainProviderDetails");
        }

        const provider = config.activeProvider || 'gemini';
        const keys = {
            gemini: 'geminiApiKey',
            openrouter: 'openRouterApiKey',
            groq: 'groqApiKey',
            hyperbolic: 'hyperbolicApiKey',
            cerebras: 'cerebrasApiKey',
            openai_compatible: 'openaiCompatibleApiKey'
        };
        const models = {
            gemini: 'geminiModel',
            openrouter: 'openRouterModel',
            groq: 'groqModel',
            hyperbolic: 'hyperbolicModel',
            cerebras: 'cerebrasModel',
            openai_compatible: 'openaiCompatibleModel'
        };
        const defaults = {
            gemini: 'gemini-2.5-flash',
            openrouter: 'google/gemini-2.0-flash-exp:free',
            groq: 'llama-3.3-70b-versatile',
            hyperbolic: 'deepseek-ai/DeepSeek-V3-0324',
            cerebras: 'llama-3.3-70b',
            openai_compatible: 'local-model'
        };

        if (!keys[provider]) {
            throw new Error(`Unknown provider: ${provider}`);
        }

        const apiKey = config[keys[provider]];
        const model = config[models[provider]] || defaults[provider];

        // For openai_compatible, the endpoint is required
        if (provider === 'openai_compatible') {
            const endpoint = normalizeOpenAICompatibleEndpoint(config.openaiCompatibleEndpoint);
            if (!endpoint) {
                throw new Error(`OpenAI Compatible endpoint not configured`);
            }
            // Allow empty key for local LLMs
            const effectiveKey = apiKey || 'sk-local';
            return {
                provider,
                apiKey: effectiveKey,
                model,
                customEndpoint: endpoint
            };
        }

        if (!apiKey) {
            throw new Error(`${provider} API key not configured`);
        }

        if (!model) {
            throw new Error(`${provider} model not specified`);
        }

        return {
            provider,
            apiKey,
            model
        };
    }

    async function callObserver({ goal, screenshot }) {
        if (!goal || typeof goal !== 'string') {
            throw new Error("Invalid goal provided to callObserver");
        }

        const config = await getProviderConfig();
        const provider = config.visionProvider || 'gemini';
        let apiKey = config.visionApiKey;
        const model = config.visionModel || VISION_MODELS[provider]?.[0]?.val;
        const customEndpoint = provider === 'openai_compatible'
            ? normalizeOpenAICompatibleEndpoint(config.visionCustomEndpoint)
            : undefined;

        // For openai_compatible, allow empty key (for local LLMs) but require endpoint
        if (provider === 'openai_compatible') {
            if (!customEndpoint) {
                throw new Error("Vision AI endpoint URL not configured. Set it in Settings.");
            }
            apiKey = apiKey || 'sk-local';
        }

        if (!apiKey || !model) {
            throw new Error("Vision AI not configured. Set Vision provider, model, and API key in Settings.");
        }

        if (!screenshot) {
            throw new Error("No screenshot provided to callObserver");
        }

        const userMessage = `USER'S GOAL: "${goal}"

Analyze the screenshot. Identify ALL visible interactive elements.
For each element, determine its safe_point (the safest center pixel coordinate guaranteed to land inside the element).
Output ONLY a valid JSON array as specified in your instructions. No other text.`;

        const rawResponse = await callLLMCore({
            provider, apiKey, model, customEndpoint,
            systemPrompt: OBSERVER_SYSTEM_PROMPT,
            userMessage,
            imageBase64: screenshot,
            temperature: 0.1
        });

        // Parse the vision JSON and normalize safe_point → center for planner/executor
        let visionElements = [];
        try {
            const jsonMatch = rawResponse.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                visionElements = JSON.parse(jsonMatch[0]).map(el => {
                    if (el.safe_point && !el.center) {
                        el.center = { x: Number(el.safe_point.x), y: Number(el.safe_point.y) };
                    }
                    return el;
                });
            }
        } catch (e) {
            console.warn("Vision JSON parse failed, using raw text:", e.message);
        }

        return { raw: rawResponse, elements: visionElements };
    }

    function getNavigationHint(goal, currentUrl) {
        const g = goal.toLowerCase();
        const url = (currentUrl || '').toLowerCase();
        const hints = [];

        const searchTerms = ['search', 'find', 'look up', 'google', 'look for'];
        const siteKeywords = {
            'google': 'https://www.google.com',
            'coursera': 'https://www.coursera.org',
            'youtube': 'https://www.youtube.com',
            'amazon': 'https://www.amazon.com',
            'wikipedia': 'https://en.wikipedia.org',
            'github': 'https://github.com',
            'stackoverflow': 'https://stackoverflow.com',
            'reddit': 'https://www.reddit.com',
            'twitter': 'https://twitter.com',
            'linkedin': 'https://www.linkedin.com',
            'ebay': 'https://www.ebay.com',
        };
        const explicitlyMentionedSites = Object.keys(siteKeywords).filter(site => g.includes(site));

        for (const [site, siteUrl] of Object.entries(siteKeywords)) {
            if (g.includes(site) && !url.includes(site)) {
                hints.push(`NAVIGATION HINT: The user mentioned "${site}" but you are NOT on ${site}. Navigate to ${siteUrl} first.`);
            }
        }

        if (hints.length === 0 && explicitlyMentionedSites.length === 0 && searchTerms.some(t => g.includes(t))) {
            const isSearchEngine = url.includes('google.com') || url.includes('bing.com') || url.includes('duckduckgo.com');
            if (!isSearchEngine) {
                hints.push(`NAVIGATION HINT: The user wants to search, but you are NOT on a search engine. Navigate to https://www.google.com first.`);
            }
        }

        return hints.length > 0 ? '\n\n⚠️ ' + hints.join('\n⚠️ ') : '';
    }

    async function callPlanner({ goal, observerText, stuckReport, visionElements }) {
        if (!goal || typeof goal !== 'string') {
            throw new Error("Invalid goal provided to callPlanner");
        }

        const config = await getProviderConfig();
        const { provider, apiKey, model, customEndpoint } = getMainProviderDetails(config);

        const navHint = getNavigationHint(goal, pageContext?.url);

        let userMessage = `USER GOAL: "${goal}"

PAGE: ${pageContext?.title || 'Unknown'} (${pageContext?.url || 'Unknown'})${navHint}`;

        // Send vision elements JSON to planner
        const elements = visionElements || pageContext?.visionElements || [];
        if (elements.length > 0) {
            userMessage += `\n\n=== VISION ELEMENTS (detected from screenshot) ===\n${JSON.stringify(elements, null, 1)}`;
        } else if (observerText) {
            userMessage += `\n\n=== VISION ANALYSIS (raw) ===\n${observerText}`;
        }

        if (pageContext?.content) {
            userMessage += `\n\n=== PAGE TEXT (truncated) ===\n${pageContext.content.substring(0, 8000)}`;
        }

        if (agentSession?.summary) {
            userMessage += `\n\n=== PREVIOUS STEPS SUMMARY ===\n${agentSession.summary}`;
        }

        if (agentSession?.scrollMemory?.count) {
            userMessage += `\n\n=== SCROLL MEMORY ===\nScrolled ${agentSession.scrollMemory.count} times (${agentSession.scrollMemory.lastDirection || 'unknown'}) on ${agentSession.scrollMemory.lastUrl || 'current page'}. Keep track of item order after scrolling.`;
        }

        if (agentSession?.recentTurns?.length > 0) {
            const recentText = agentSession.recentTurns.map(t => `Step ${t.step}: ${t.action} → ${t.result}`).join('\n');
            userMessage += `\n\n=== RECENT STEPS ===\n${recentText}`;
        }

        if (stuckReport) {
            userMessage += `\n\n=== ⚠️ STUCK REPORT ===\n${stuckReport}\nYou MUST try a COMPLETELY DIFFERENT approach. Do NOT repeat previous actions.`;
        }

        try {
            return await callLLMCore({
                provider, apiKey, model, customEndpoint,
                systemPrompt: PLANNER_SYSTEM_PROMPT,
                userMessage,
                temperature: 0.3
            });
        } catch (error) {
            console.error('Planner error:', error);
            throw new Error(`Planner failed: ${error.message}`);
        }
    }

    async function callExecutor({ goal, planText, stuckReport, visionElements }) {
        if (!goal || typeof goal !== 'string') {
            throw new Error("Invalid goal provided to callExecutor");
        }

        const config = await getProviderConfig();
        const { provider, apiKey, model, customEndpoint } = getMainProviderDetails(config);

        const navHint = getNavigationHint(goal, pageContext?.url);

        let userMessage = `USER GOAL: "${goal}"`;

        if (planText) {
            userMessage += `\n\n=== PLANNER'S STRATEGY ===\n${planText}`;
        }

        // Send vision elements JSON to executor
        const elements = visionElements || pageContext?.visionElements || [];
        if (elements.length > 0) {
            userMessage += `\n\n=== VISION ELEMENTS (use center coordinates for actions) ===\n${JSON.stringify(elements, null, 1)}`;
        }

        userMessage += `\n\nPAGE: ${pageContext?.title || 'Unknown'} (${pageContext?.url || 'Unknown'})${navHint}`;

        if (agentSession?.recentTurns?.length > 0) {
            const recentText = agentSession.recentTurns.map(t => `Step ${t.step}: ${t.action} → ${t.result}`).join('\n');
            userMessage += `\n\n=== RECENT STEPS ===\n${recentText}`;
        }

        if (stuckReport) {
            userMessage += `\n\n=== ⚠️ STUCK ===\n${stuckReport}\nOutput "replan" if you cannot proceed.`;
        }

        userMessage += `\n\nExecute the NEXT incomplete step from the plan. Output <thought> then ONE JSON command.`;

        try {
            return await callLLMCore({
                provider, apiKey, model, customEndpoint,
                systemPrompt: EXECUTOR_SYSTEM_PROMPT,
                userMessage,
                temperature: 0.0
            });
        } catch (error) {
            console.error('Executor error:', error);
            throw new Error(`Executor failed: ${error.message}`);
        }
    }

    async function callAssistantQA({ goal }) {
        const config = await getProviderConfig();
        const { provider, apiKey, model, customEndpoint } = getMainProviderDetails(config);
        const fallbackPrompt = mode === 'agent' ? AGENT_SYSTEM_PROMPT : ASSISTANT_SYSTEM_PROMPT;
        const customSysPrompt = config.systemPrompt
            ? `${fallbackPrompt}\n\nCUSTOM INSTRUCTIONS:\n${config.systemPrompt}`
            : fallbackPrompt;

        let userMessage = goal;

        if (pageContext?.content) {
            const domain = pageContext.url ? new URL(pageContext.url).hostname.replace('www.', '') : 'unknown';
            const contextPrefix = `You are currently looking at a web page with me:

**Page Title:** ${pageContext.title}
**Website:** ${domain}
**URL:** ${pageContext.url}

**Page Content:**
${pageContext.content.substring(0, 10000)}

---
Now respond to my question as if we're both looking at this page together.`;
            userMessage = contextPrefix + '\n\n**My question:** ' + goal;
        }

        let fullPrompt = '';
        const recentHistory = getOptimizedHistory(chatHistory);
        if (recentHistory.length > 0) {
            fullPrompt = recentHistory.map(m => {
                const role = m.role === 'model' ? 'Assistant' : 'User';
                return `${role}: ${m.parts[0].text}`;
            }).join('\n\n') + '\n\nUser: ' + userMessage;
        } else {
            fullPrompt = userMessage;
        }

        const response = await callLLMCore({
            provider, apiKey, model, customEndpoint,
            systemPrompt: customSysPrompt,
            userMessage: fullPrompt,
            temperature: 0.5
        });

        chatHistory.push({ role: "user", parts: [{ text: goal }] });
        chatHistory.push({ role: "model", parts: [{ text: response }] });
        return response;
    }

    // ========================================================================
    // LEGACY callLLM (used by handleAnalyzeRequest for page summary)
    // ========================================================================
    async function callLLM(userPromptText) {
        const config = await getProviderConfig();
        const { provider, apiKey, model, customEndpoint } = getMainProviderDetails(config);
        const fallbackPrompt = mode === 'agent' ? AGENT_SYSTEM_PROMPT : ASSISTANT_SYSTEM_PROMPT;
        const customSysPrompt = config.systemPrompt
            ? `${fallbackPrompt}\n\nCUSTOM INSTRUCTIONS:\n${config.systemPrompt}`
            : fallbackPrompt;

        let fullPrompt = userPromptText;
        if (pageContext?.content && !userPromptText.includes(pageContext.content.substring(0, 50))) {
            const domain = pageContext.url ? new URL(pageContext.url).hostname.replace('www.', '') : 'unknown';
            fullPrompt = `You are looking at a web page with me:

**Page Title:** ${pageContext.title}
**Website:** ${domain}
**URL:** ${pageContext.url}

**Page Content:**
${pageContext.content.substring(0, 10000)}

---
${userPromptText}`;
        }

        const response = await callLLMCore({
            provider, apiKey, model, customEndpoint,
            systemPrompt: customSysPrompt,
            userMessage: fullPrompt,
            temperature: 0.4
        });

        chatHistory.push({ role: "user", parts: [{ text: userPromptText }] });
        chatHistory.push({ role: "model", parts: [{ text: response }] });
        return response;
    }

    // ========================================================================
    // EXECUTOR OUTPUT PARSER (with ID validation)
    // ========================================================================

    function parseExecutorOutput(text) {
        if (!text || typeof text !== 'string') {
            throw new Error("Invalid executor output: empty or not a string");
        }

        let thoughtText = '';
        const thoughtMatch = text.match(/<thought>([\s\S]*?)<\/thought>/i);
        if (thoughtMatch) {
            thoughtText = thoughtMatch[1].trim();
        }

        const cleaned = text.replace(/<thought>[\s\S]*?<\/thought>/gi, '').trim();

        let command = null;
        try {
            const fencedJson = cleaned.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
            if (fencedJson) {
                command = JSON.parse(fencedJson[1]);
            } else {
                const jsonMatch = cleaned.match(/\{[^{}]*\}/);
                if (jsonMatch) {
                    command = JSON.parse(jsonMatch[0]);
                }
            }
        } catch (parseError) {
            throw new Error(`Failed to parse executor JSON: ${parseError.message}`);
        }

        if (!command || typeof command !== 'object') {
            throw new Error("Executor did not return a valid JSON command");
        }

        if (!command.action) {
            throw new Error("Executor command missing required 'action' field");
        }

        // Block navigate to search result URLs — force the agent to use the search bar
        if (command.action === 'navigate' && command.value) {
            const navUrl = command.value.toLowerCase();
            if (navUrl.includes('search_query=') || navUrl.includes('?q=') || navUrl.includes('&q=') ||
                navUrl.includes('/search?') || navUrl.includes('/results?')) {
                return {
                    thought: thoughtText + ` [AUTO-REJECTED: Cannot navigate to search URL "${command.value}". Must use the search bar on the page instead.]`,
                    command: { action: 'replan', value: `Do NOT navigate to search URLs. Find the search input on the page, type the query, and submit it.` }
                };
            }
        }

        // For coordinate-based actions, validate x/y exist
        const noCoordActions = ['scroll', 'navigate', 'done', 'replan', 'ask_user', 'respond', 'wait', 'go_back', 'get_url', 'page_down', 'page_up'];
        if (!noCoordActions.includes(command.action)) {
            if (command.x == null || command.y == null) {
                // Try to get coordinates from vision elements if visionId is provided
                if (command.visionId != null && pageContext?.visionElements) {
                    const el = pageContext.visionElements.find(e => e.id === command.visionId || e.id === String(command.visionId));
                    if (el && el.center) {
                        command.x = el.center.x;
                        command.y = el.center.y;
                    }
                }
                // Legacy fallback: if targetId is provided, convert to coordinate-based
                if (command.x == null && command.targetId != null) {
                    command.useTargetId = true;
                }
                if (command.x == null && !command.useTargetId) {
                    return {
                        thought: thoughtText + ` [AUTO-REJECTED: No coordinates (x, y) provided for action "${command.action}"]`,
                        command: { action: 'replan', value: `Executor did not provide click coordinates. Must use center coordinates from vision elements.` }
                    };
                }
            }
        }

        return { thought: thoughtText, command };
    }


    function updateStatus(text) {
        const statusText = document.getElementById('status-text');
        if (statusText) statusText.textContent = text;
    }

    // ========================================================================
    // INTENT ANALYZER — understands what the user ACTUALLY wants
    // ========================================================================

    async function analyzeIntent(rawGoal, currentUrl, history = []) {
        const config = await getProviderConfig();
        const { provider, apiKey, model, customEndpoint } = getMainProviderDetails(config);

        const response = await callLLMCore({
            provider, apiKey, model, customEndpoint,
            systemPrompt: `You are an Intent Analyzer for a browser automation agent. Your job is to understand what the user ACTUALLY wants, fix their mistakes, and produce a clean action plan.

You MUST output EXACTLY this JSON format and nothing else:
{"correctedQuery": "...", "searchQuery": "...", "intent": "...", "destination": "...", "destinationUrl": "...", "needsClarification": false, "clarificationQuestion": ""}

FIELDS:
- correctedQuery: The user's message with typos/grammar fixed into proper English. This is what the agent will display.
- searchQuery: The CLEAN search query to type into a search box (no typos, properly spaced, no filler words like "please", "could you"). This is what gets typed.
- intent: One of: "search_article", "search_video", "search_product", "navigate_site", "interact_page", "read_page", "general"
- destination: Where the agent should go. One of: "google", "youtube", "coursera", "amazon", "wikipedia", "github", "current_page", "specific_url", or any website name.
- destinationUrl: The full URL to navigate to (e.g., "https://www.google.com"). Use "" if staying on current page.
- needsClarification: Set to true ONLY when the intent is genuinely ambiguous and you cannot confidently determine what the user wants. If you are reasonably confident, set to false and proceed.
- clarificationQuestion: A SHORT, helpful question to ask the user. Only used when needsClarification is true.

CONTEXT:
You will be given the CURRENT PAGE URL. Use it to reason about what the user likely means.
- Consider what kind of site they are on (e-commerce, learning platform, social media, search engine, etc.)
- Think about whether their request makes sense on the current site or requires a different one.
- Use your judgment — you are a strong reasoning model. Infer intent from context clues.

WHEN TO BE DECISIVE (Anti-Clarification Rules):
- **Default to Action:** Do NOT ask for clarification if you can make a sensible executive decision. 
- **The Google Default:** If the user wants to "find", "search", or "lookup" something and doesn't name a site, ASSUME Google. Do NOT ask "Google or YouTube".
- **Implicit Navigation:** If the user says "search X on Google", do NOT ask "do you want to go there or search there". Just navigate to Google and perform the search.
- **Refinement Merging:** If the user says "in youtube instead", immediately merge it with their last query from history. Do NOT ask "what do you want to search".
- ONLY ask for clarification if the request is literally "do the thing" or "go there" with zero context. If there is a noun (e.g. "Barca news"), ACT on it.

NAVIGATION REASONING:
- If the user wants to interact with the CURRENT page, set destination="current_page".
- If a user wants to search but is on a non-search page, navigate to Google by default ONLY when no specific site is requested.
- If history contains a query and the user provides a site (e.g. "on youtube"), merge them and navigate to that site.
- If the user explicitly says a site (e.g. YouTube, Coursera, Amazon), prioritize that site over Google.
- BE AGGRESSIVE but stay on the requested site once there.

CONTEXTUAL MEMORY:
- You are given the RECENT CHAT HISTORY.
- If the user says something like "in youtube instead" or "no, search there", merge it with the PREVIOUS goal. 
- Example: History shows user asked for "how ai works". User now says "search in youtube". Your correctedQuery should be "Search how ai works on YouTube".
- DO NOT forget the original search term. If the user clarifies a destination, retain the searchQuery from previous turns.

TYPO CORRECTION RULES:
- Fix ALL spelling mistakes, spacing issues, and grammar errors.
- Remove filler words ("could you please", "hey can you").
- Keep the meaning intact.

EXAMPLES:
User (on random blog): "how ai works"
→ {"correctedQuery": "Search how AI works on Google", "searchQuery": "how AI works", "intent": "search_article", "destination": "google", "destinationUrl": "https://www.google.com", "needsClarification": false, "clarificationQuestion": ""}

User (on random blog): "search how to cook pizza"
→ {"correctedQuery": "Search how to cook pizza on Google", "searchQuery": "how to cook pizza", "intent": "search_article", "destination": "google", "destinationUrl": "https://www.google.com", "needsClarification": false, "clarificationQuestion": ""}

User (on youtube.com): "find courses on machine learning"
→ {"correctedQuery": "Search for machine learning courses on YouTube", "searchQuery": "machine learning courses", "intent": "search_video", "destination": "current_page", "destinationUrl": "", "needsClarification": false, "clarificationQuestion": ""}

User (on any page): "hi, search news of barca"
→ {"correctedQuery": "Search news of FC Barcelona on Google", "searchQuery": "FC Barcelona news", "intent": "search_article", "destination": "google", "destinationUrl": "https://www.google.com", "needsClarification": false, "clarificationQuestion": ""}

User (on coursera.org): "search ai courses"
→ {"correctedQuery": "Search for AI courses", "searchQuery": "AI courses", "intent": "interact_page", "destination": "current_page", "destinationUrl": "", "needsClarification": false, "clarificationQuestion": ""}

User (on any page): "go to coursera and search ai courses"
→ {"correctedQuery": "Go to Coursera and search for AI courses", "searchQuery": "AI courses", "intent": "navigate_site", "destination": "coursera", "destinationUrl": "https://www.coursera.org", "needsClarification": false, "clarificationQuestion": ""}

User (on any page): "click the login button"
→ {"correctedQuery": "Click the login button", "searchQuery": "", "intent": "interact_page", "destination": "current_page", "destinationUrl": "", "needsClarification": false, "clarificationQuestion": ""}

User (on any page): "go to explore and then data analyse"
→ {"correctedQuery": "Go to Explore and then Data Analysis", "searchQuery": "", "intent": "interact_page", "destination": "current_page", "destinationUrl": "", "needsClarification": false, "clarificationQuestion": ""}`,
            userMessage: `CURRENT PAGE URL: ${currentUrl || 'unknown'}

=== RECENT CHAT HISTORY ===
${history.length > 0 ? history.map(m => `${m.role === 'model' ? 'Assistant' : 'User'}: ${m.parts[0].text}`).join('\n') : "No previous history."}

=== NEW USER REQUEST ===
"${rawGoal}"

Analyze the new request. If it is a refinement of the history (e.g. answering a question about where to search), merge it with the previous search terms. Output JSON.`,
            temperature: 0.0
        });

        try {
            const jsonMatch = response.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                if (parsed.correctedQuery && parsed.intent) return parsed;
            }
        } catch (e) {
            console.log("Intent analysis parse failed:", e);
        }

        return {
            correctedQuery: rawGoal,
            searchQuery: rawGoal,
            intent: 'general',
            destination: 'current_page',
            destinationUrl: ''
        };
    }

    // ========================================================================
    // MULTI-AGENT ORCHESTRATOR
    // ========================================================================

    async function runAgentSession(goal) {
        agentStopped = false;
        agentTaskLog = [];

        agentSession = {
            goal,
            planText: null,
            summary: '',
            stepCount: 0,
            recentTurns: [],
            visionCache: agentSession?.visionCache || null,
            stuckDetector: new StuckDetector(),
            intent: null,
            scrollMemory: { count: 0, lastDirection: null, lastUrl: null },
            directSearchAttempted: false
        };

        startLoading();

        try {
            const tab = await getActiveTab();
            tabId = tab.id;

            // --- STEP 0: Intent Analysis (fix typos, understand what user wants) ---
            updateStatus(`Analyzing: "${goal}"`);
            thoughtDisplay.addThought(`Analyzing your request: "${goal}"`, 'analyzing');

            const history = getOptimizedHistory(chatHistory);
            const intent = await analyzeIntent(goal, tab.url, history);
            agentSession.intent = intent;

            thoughtDisplay.addThought(`Understanding intent: ${intent.intent}`, 'thinking');

            if (intent.needsClarification) {
                addMessage(`❓ ${intent.clarificationQuestion || 'Could you clarify what you want me to do?'}`, 'ai');
                stopLoading();
                return;
            }

            const correctedGoal = intent.correctedQuery || goal;
            if (correctedGoal.toLowerCase() !== goal.toLowerCase()) {
                // SILENT: addMessage(`✏️ Understood as: "${correctedGoal}"`, 'ai', false);
                console.log(`Understood as: "${correctedGoal}"`);
            }
            if (intent.destination && intent.destination !== 'current_page') {
                updateStatus(`Target: ${intent.destination} (${intent.destinationUrl})`);
                console.log(`Target: ${intent.destination}`);
            }

            agentSession.goal = correctedGoal;

            // --- STEP 1: Navigate to destination if needed ---
            if (intent.destinationUrl && intent.destination !== 'current_page') {
                const currentUrl = (pageContext?.url || tab.url || '').toLowerCase();
                const destDomain = intent.destinationUrl.replace(/https?:\/\/(www\.)?/, '').split('/')[0];
                if (!currentUrl.includes(destDomain)) {
                    thoughtDisplay.addThought(`Navigating to ${intent.destination}`, 'executing');
                    updateStatus(`Navigating to ${intent.destinationUrl}...`);
                    await chrome.tabs.update(tab.id, { url: intent.destinationUrl });
                    await new Promise(r => setTimeout(r, 2500));
                    await waitForPageReady();
                    agentSession.recentTurns.push({
                        step: 0,
                        action: `Navigated to ${intent.destinationUrl}`,
                        result: 'ok'
                    });
                    thoughtDisplay.addThought(`Arrived at ${intent.destination}`, 'thinking');
                }
            }

            // Fast-path fallback for YouTube search requests.
            try {
                const activeTabNow = await getActiveTab();
                if (shouldTryDirectYouTubeSearch(intent, activeTabNow.url)) {
                    updateStatus(`Searching YouTube for "${intent.searchQuery}"...`);
                    thoughtDisplay.addThought(`Direct YouTube search: "${intent.searchQuery}"`, 'executing');
                    const directRes = await tryDirectYouTubeSearch(activeTabNow.id, intent.searchQuery);
                    if (directRes?.success) {
                        agentSession.directSearchAttempted = true;
                        await new Promise(r => setTimeout(r, 1000));
                        await waitForPageReady();
                        addMessage(`✅ Searched YouTube for **${intent.searchQuery}**.`, 'ai');
                        return;
                    }
                }
            } catch (e) { }

            // --- STEP 2: Extract page, then run Observer with DOM context ---
            updateStatus('Analyzing page content...');
            thoughtDisplay.addThought('Scanning page structure and elements', 'analyzing');

            const enrichedGoal = agentSession.goal;
            const { ctx, observerText, visionElements, screenshot } = await extractWithObserver(tab.id, enrichedGoal);
            pageContext = ctx;

            if (visionElements && visionElements.length > 0) {
                thoughtDisplay.addThought(`Visual analysis complete — found ${visionElements.length} elements`, 'thinking');
                updateStatus('Vision analysis complete. Planning...');
            } else if (observerText) {
                thoughtDisplay.addThought('Visual analysis complete', 'thinking');
                updateStatus('Vision analysis complete. Planning...');
            }

            // --- STEP 3: Complexity routing ---
            const route = routeComplexity(enrichedGoal);

            if (route === 'qa') {
                stopLoading();
                startLoading();
                const answer = await callAssistantQA({ goal: enrichedGoal });
                stopLoading();
                addStreamingMessage(answer, () => {
                    saveChatState();
                });
                return;
            }

            // Build enriched goal with intent context for planner/executor
            let goalWithIntent = enrichedGoal;
            if (intent.searchQuery && intent.searchQuery !== enrichedGoal) {
                goalWithIntent += `\n\nINTENT CONTEXT:
- Clean search query to use: "${intent.searchQuery}"
- Intent type: ${intent.intent}
- Target site: ${intent.destination}
IMPORTANT: When typing into a search box, use the CLEAN search query "${intent.searchQuery}", NOT the user's raw text.`;
            }

            // --- STEP 4: Plan (for 'planned' route) ---
            let planText = null;
            if (route === 'planned') {
                thoughtDisplay.addThought('Creating action plan...', 'planning');
                planText = await callPlanner({ goal: goalWithIntent, observerText, stuckReport: null, visionElements });
                agentSession.planText = planText;
                addMessage(`📋 **Plan:**\n${extractPlanSummary(planText)}`, 'ai', false);
                thoughtDisplay.addThought('Plan ready, starting execution', 'executing');
            } else {
                planText = `Simple task. Execute: ${goalWithIntent}`;
                agentSession.planText = planText;
                thoughtDisplay.addThought('Executing simple task', 'executing');
            }

            // --- STEP 5: Execute loop ---
            while (agentSession.stepCount < MAX_AGENT_STEPS && !agentStopped) {
                if (agentStopped) break;

                const stuckReport = agentSession.stuckDetector.getReport();

                if (agentSession.stuckDetector.shouldEscalate()) {
                    updateStatus('Agent stuck — replanning...');
                    agentSession.stuckDetector.reset();

                    const { ctx: newCtx, observerText: newObs, visionElements: newVis } = await extractWithObserver(tabId, goalWithIntent);
                    pageContext = newCtx;

                    planText = await callPlanner({ goal: goalWithIntent, observerText: newObs, stuckReport, visionElements: newVis });
                    agentSession.planText = planText;
                    addMessage(`📋 **New Plan:**\n${extractPlanSummary(planText)}`, 'ai', false);
                    continue;
                }

                // Call Executor with vision elements
                const currentVisionElements = pageContext?.visionElements || [];
                const execResponse = await callExecutor({ goal: goalWithIntent, planText: agentSession.planText, stuckReport, visionElements: currentVisionElements });
                let parsed;
                try {
                    parsed = parseExecutorOutput(execResponse);
                } catch (parseErr) {
                    addMessage(`⚠️ Executor error: ${parseErr.message}. Replanning...`, 'ai', false);
                    agentSession.planText = null;
                    continue;
                }

                const { thought, command } = parsed;

                let thoughtEl = null;
                if (thought) {
                    // Show valid thought temporarily
                    thoughtEl = addThoughtMessage(thought);
                    await new Promise(r => setTimeout(r, 2000)); // Let user read thought
                    if (thoughtEl && thoughtEl.parentNode) {
                        thoughtEl.remove(); // Ephemeral: removing thought
                    }
                }

                // Add thought display for successful parsing
                thoughtDisplay.addThought(`Parsed action: ${command.action}`, 'executing');

                // Handle meta-commands
                if (command.action === 'replan') {
                    if (thoughtEl && thoughtEl.parentNode) thoughtEl.remove();

                    // One-shot fallback: recover YouTube searches even when vision misses the search box.
                    try {
                        const currentUrl = pageContext?.url || '';
                        if (!agentSession.directSearchAttempted && shouldTryDirectYouTubeSearch(intent, currentUrl)) {
                            agentSession.directSearchAttempted = true;
                            const directRes = await tryDirectYouTubeSearch(tabId, intent.searchQuery);
                            if (directRes?.success) {
                                await new Promise(r => setTimeout(r, 1000));
                                await waitForPageReady();
                                addMessage(`✅ Searched YouTube for **${intent.searchQuery}**.`, 'ai');
                                break;
                            }
                        }
                    } catch (e) { }

                    thoughtDisplay.addThought('Replanning strategy...', 'planning');
                    updateStatus(`Replanning: ${command.value || 'Executor requested replan'}`);
                    const { ctx: rpCtx, observerText: rpObs, visionElements: rpVis } = await extractWithObserver(tabId, goalWithIntent);
                    pageContext = rpCtx;
                    planText = await callPlanner({ goal: goalWithIntent, observerText: rpObs, stuckReport: command.value, visionElements: rpVis });
                    agentSession.planText = planText;
                    addMessage(`📋 **New Plan:**\n${extractPlanSummary(planText)}`, 'ai', false);
                    thoughtDisplay.addThought('New plan ready', 'executing');
                    continue;
                }
                if (command.action === 'done') {
                    if (agentSession.scrollMemory?.count) {
                        const memoryLine = `Scrolls: ${agentSession.scrollMemory.count} (${agentSession.scrollMemory.lastDirection || 'unknown'}, ${agentSession.scrollMemory.lastUrl || 'current page'})`;
                        agentSession.recentTurns.push({
                            step: agentSession.stepCount + 1,
                            action: memoryLine,
                            result: 'note'
                        });
                    }
                    if (thoughtEl && thoughtEl.parentNode) thoughtEl.remove(); // Clear last thought before done
                    const summary = command.value || "Task complete.";
                    const stepsText = agentSession.recentTurns.length > 0
                        ? agentSession.recentTurns.map(t => t.action).join('  ')
                        : '';
                    addMessage(`? ${summary}${stepsText ? '\n\n**Steps:** ' + stepsText : ''}`, 'ai');
                    break;
                }

                if (thoughtEl && thoughtEl.parentNode) {
                    thoughtEl.remove();
                }

                if (command.action === 'ask_user' || command.action === 'respond') {
                    addMessage(`❓ ${command.value || 'The agent needs your input.'}`, 'ai');
                    break;
                }

                // Execute the command on page
                const label = command.visionId != null
                    ? getVisionElementLabel(command.visionId) || `element #${command.visionId} at (${command.x}, ${command.y})`
                    : command.action;
                const actionVerb = command.action === 'click' ? 'Clicking'
                    : command.action === 'type' ? 'Typing in'
                        : command.action === 'scroll' ? 'Scrolling'
                            : command.action === 'submit' ? 'Submitting'
                                : command.action === 'navigate' ? 'Navigating to'
                                    : command.action;

                // Show thought before executing action
                thoughtDisplay.addThought(`${actionVerb} ${label}`, 'executing');
                const stepMsg = command.value && command.action !== 'scroll'
                    ? `⚡ ${actionVerb} **${label}** → "${command.value}"`
                    : `⚡ ${actionVerb} **${label}**`;

                // SILENT EXECUTION: Only update status, do not add to chat history
                updateStatus(stepMsg.replace('⚡ ', '').replace(/\*\*/g, ''));
                console.log(stepMsg);
                // addMessage(stepMsg, 'ai', false); // COMMENTED OUT FOR SILENT MODE

                if (command.action === 'scroll') {
                    const memory = agentSession.scrollMemory || { count: 0, lastDirection: null, lastUrl: null };
                    memory.count += 1;
                    memory.lastDirection = command.value || memory.lastDirection;
                    memory.lastUrl = pageContext?.url || tab.url || memory.lastUrl;
                    agentSession.scrollMemory = memory;
                }

                if (command.action === 'navigate') {
                    const targetUrl = command.value || command.url;
                    if (targetUrl) {
                        await chrome.tabs.update(tabId, { url: targetUrl });
                        await new Promise(r => setTimeout(r, 2000));
                        await waitForPageReady();
                    }
                } else if (command.action === 'go_back') {
                    await chrome.tabs.goBack(tabId);
                    await new Promise(r => setTimeout(r, 1500));
                    await waitForPageReady();
                } else if (command.x != null && command.y != null && !command.useTargetId) {
                    // Coordinate-based execution (new vision system)
                    const res = await executeCoordinateAction(tabId, command);
                    if (!res || !res.success) {
                        addMessage(`? Failed: ${res?.error || 'Unknown error'}`, 'ai', false);
                        agentSession.stuckDetector.record(command, '');
                        agentSession.stepCount++;
                        continue;
                    }
                } else {
                    // Legacy DOM-based execution fallback
                    const res = await executeActionWithRetry(tabId, command);
                    if (!res || !res.success) {
                        addMessage(`? Failed: ${res?.error || 'Unknown error'}`, 'ai', false);
                        agentSession.stuckDetector.record(command, '');
                        agentSession.stepCount++;
                        continue;
                    }
                }

                await new Promise(r => setTimeout(r, 700));

                // Record step
                agentSession.stepCount++;
                const turnRecord = {
                    step: agentSession.stepCount,
                    action: `${command.action} ${label}${command.value ? ': ' + command.value : ''}`,
                    result: 'ok'
                };
                agentSession.recentTurns.push(turnRecord);
                agentTaskLog.push(`- ${turnRecord.action}`);

                // Refresh page context (lightweight — get basic page info)
                try {
                    await waitForPageReady(5000);
                    const lightCtx = await sendToContentScript(tabId, { action: "getPageContent" });
                    if (lightCtx && lightCtx.content) {
                        // Preserve existing vision elements until next full vision scan
                        lightCtx.visionElements = pageContext?.visionElements || [];
                        pageContext = lightCtx;
                    }
                } catch (e) {
                    try {
                        pageContext = await extractPageContent();
                    } catch (e2) { }
                }

                agentSession.stuckDetector.record(command, hashPageContext(pageContext));
                compressAgentHistory();
            }

            if (agentSession.stepCount >= MAX_AGENT_STEPS && !agentStopped) {
                addMessage(`⏹️ Reached maximum ${MAX_AGENT_STEPS} steps. Stopping.`, 'ai');
            }

            saveChatState();
        } catch (err) {
            if (err.message !== "Request stopped") {
                thoughtDisplay.addThought(`Error: ${err.message}`, 'error');
                addMessage(`Error: ${err.message}`, 'ai');
            }
        } finally {
            stopLoading();
        }
    }

    function extractPlanSummary(planText) {
        const planMatch = planText.match(/<plan>([\s\S]*?)<\/plan>/i);
        if (planMatch) return planMatch[1].trim();
        const lines = planText.split('\n').filter(l => /^\s*(STEP|\d+[\.\)]|-)/.test(l));
        if (lines.length > 0) return lines.join('\n');
        return planText.substring(0, 500);
    }

    // ========================================================================
    // PARALLEL EXTRACTION + OBSERVER
    // ========================================================================

    async function extractWithObserver(targetTabId, goal) {
        // Inject content script for basic page info and action execution
        try {
            await chrome.scripting.executeScript({
                target: { tabId: targetTabId },
                files: ['content.js']
            });
        } catch (e) { }
        await new Promise(r => setTimeout(r, 300));

        // Capture a clean screenshot (no overlays) for vision analysis
        const screenshot = await captureScreenshot();

        // Get basic page context (title, URL, text) without overlays
        let ctx = {};
        try {
            const sendMsg = (msg) => new Promise((res, rej) => {
                chrome.tabs.sendMessage(targetTabId, msg, (response) => {
                    if (chrome.runtime.lastError) rej(chrome.runtime.lastError);
                    else res(response);
                });
            });
            ctx = await sendMsg({ action: "getPageContent" }) || {};
        } catch (e) {
            console.log("Page content extraction failed (non-critical):", e.message);
        }
        ctx.screenshot = screenshot;

        // Run vision observer — pure screenshot analysis, no DOM
        let visionResult = null;
        try {
            visionResult = await runObserverIfNeeded(goal, screenshot);
        } catch (e) {
            console.log("Observer failed (non-critical):", e.message);
        }

        // Store parsed vision elements in context for planner/executor
        if (visionResult) {
            ctx.visionElements = visionResult.elements || [];
            ctx.visionRaw = visionResult.raw || '';
        }

        return { ctx, observerText: visionResult ? visionResult.raw : null, visionElements: visionResult?.elements || [], screenshot };
    }

    async function runObserverIfNeeded(goal, screenshot) {
        if (!screenshot) return null;

        const hash = await hashScreenshot(screenshot);

        if (agentSession?.visionCache?.screenshotHash === hash && agentSession.visionCache.visionResult) {
            return agentSession.visionCache.visionResult;
        }

        const visionResult = await callObserver({ goal, screenshot });

        if (agentSession) {
            agentSession.visionCache = {
                screenshotHash: hash,
                visionResult,
                url: pageContext?.url
            };
        }

        return visionResult;
    }

    // ========================================================================
    // INITIALIZE + EVENT LISTENERS
    // ========================================================================

    initialize();

    // Scroll-to-bottom button logic
    chatContainer.addEventListener('scroll', () => {
        const isNearBottom = chatContainer.scrollHeight - chatContainer.scrollTop - chatContainer.clientHeight < 150;
        if (isNearBottom) {
            scrollToBottomBtn.classList.add('hidden');
        } else {
            scrollToBottomBtn.classList.remove('hidden');
        }
    });

    scrollToBottomBtn.addEventListener('click', () => {
        chatContainer.scrollTo({
            top: chatContainer.scrollHeight,
            behavior: 'smooth'
        });
        scrollToBottomBtn.classList.add('hidden');
    });

    tabChatBtn.addEventListener('click', () => setMode('chat'));
    tabAgentBtn.addEventListener('click', () => setMode('agent'));

    providerSelect.addEventListener('change', () => {
        updateUIForProvider(providerSelect.value);
    });

    visionProviderSelect.addEventListener('change', () => {
        updateVisionUIForProvider(visionProviderSelect.value);
    });

    modelSelect.addEventListener('change', () => {
        if (modelSelect.value === 'custom') customModelInput.classList.remove('hidden');
        else customModelInput.classList.add('hidden');
    });

    visionModelSelect.addEventListener('change', () => {
        if (visionModelSelect.value === 'custom') visionCustomModelInput.classList.remove('hidden');
        else visionCustomModelInput.classList.add('hidden');
    });

    saveKeyBtn.addEventListener('click', () => {
        const key = apiKeyInput.value.trim();
        const sysPrompt = systemPromptInput.value.trim();
        const model = modelSelect.value === 'custom' ? customModelInput.value.trim() : modelSelect.value;
        const visionModel = visionModelSelect.value === 'custom' ? visionCustomModelInput.value.trim() : visionModelSelect.value;
        const visionProvider = visionProviderSelect.value;
        const visionApiKey = visionApiKeyInput.value.trim();
        const provider = providerSelect.value;
        const targetLang = targetLangSelect.value;
        const customEndpoint = customEndpointInput ? normalizeOpenAICompatibleEndpoint(customEndpointInput.value) : '';
        const visionCustomEndpoint = visionCustomEndpointInput ? normalizeOpenAICompatibleEndpoint(visionCustomEndpointInput.value) : '';

        // For openai_compatible, endpoint is required
        if (provider === 'openai_compatible' && !customEndpoint) {
            showSetupStatus('Custom Endpoint URL is required for OpenAI Compatible', 'error');
            return;
        }

        // For openai_compatible, allow empty key (for local LLMs)
        const keyRequired = provider !== 'openai_compatible';
        if (keyRequired && !key) {
            showSetupStatus('API Key is required', 'error');
            return;
        }

        const effectiveKey = provider === 'openai_compatible' ? (key || 'sk-local') : key;

        let storageObj = {
            activeProvider: provider,
            systemPrompt: sysPrompt,
            targetLanguage: targetLang,
            visionModel: visionModel,
            visionProvider: visionProvider,
            visionApiKey: visionApiKey
        };

        if (provider === 'gemini') { storageObj.geminiApiKey = effectiveKey; storageObj.geminiModel = model; }
        else if (provider === 'openrouter') { storageObj.openRouterApiKey = effectiveKey; storageObj.openRouterModel = model; }
        else if (provider === 'groq') { storageObj.groqApiKey = effectiveKey; storageObj.groqModel = model; }
        else if (provider === 'hyperbolic') { storageObj.hyperbolicApiKey = effectiveKey; storageObj.hyperbolicModel = model; }
        else if (provider === 'cerebras') { storageObj.cerebrasApiKey = effectiveKey; storageObj.cerebrasModel = model; }
        else if (provider === 'openai_compatible') {
            storageObj.openaiCompatibleApiKey = effectiveKey;
            storageObj.openaiCompatibleModel = model;
            storageObj.openaiCompatibleEndpoint = customEndpoint;
        }

        // Save vision custom endpoint if using openai_compatible for vision
        if (visionProvider === 'openai_compatible' && visionCustomEndpoint) {
            storageObj.visionCustomEndpoint = visionCustomEndpoint;
        }

        chrome.storage.local.set(storageObj, () => {
            showSetupStatus('Settings saved!', 'success');
            setTimeout(() => showMainView(), 800);
        });
    });

    settingsBtn.addEventListener('click', () => {
        chrome.storage.local.get(['activeProvider', 'geminiApiKey', 'openRouterApiKey', 'groqApiKey', 'hyperbolicApiKey', 'cerebrasApiKey', 'geminiModel', 'openRouterModel', 'groqModel', 'hyperbolicModel', 'cerebrasModel', 'visionModel', 'visionProvider', 'visionApiKey', 'visionCustomEndpoint', 'systemPrompt', 'targetLanguage'], (data) => {
            const currentProv = data.activeProvider || 'gemini';
            providerSelect.value = currentProv;
            updateUIForProvider(currentProv);

            if (data.systemPrompt) systemPromptInput.value = data.systemPrompt;
            if (data.targetLanguage) targetLangSelect.value = data.targetLanguage;

            const visionProv = data.visionProvider || 'gemini';
            visionProviderSelect.value = visionProv;
            updateVisionUIForProvider(visionProv);
            if (data.visionApiKey) visionApiKeyInput.value = data.visionApiKey;
            if (data.visionCustomEndpoint && visionCustomEndpointInput) {
                visionCustomEndpointInput.value = data.visionCustomEndpoint;
            }

            if (data.visionModel) {
                let visionMod = data.visionModel;
                let visionExists = VISION_MODELS[visionProv]?.find(o => o.val === visionMod);
                if (visionExists) {
                    visionModelSelect.value = visionMod;
                    visionCustomModelInput.classList.add('hidden');
                } else {
                    visionModelSelect.value = 'custom';
                    visionCustomModelInput.value = visionMod;
                    visionCustomModelInput.classList.remove('hidden');
                }
            }

            if (currentProv === 'gemini') {
                apiKeyInput.value = data.geminiApiKey || '';
                modelSelect.value = data.geminiModel || 'gemini-2.5-flash';
            } else if (currentProv === 'openrouter') {
                apiKeyInput.value = data.openRouterApiKey || '';
                let mod = data.openRouterModel || 'google/gemini-2.0-flash-exp:free';
                let exists = MODEL_OPTIONS.openrouter.find(o => o.val === mod);
                if (exists) { modelSelect.value = mod; customModelInput.classList.add('hidden'); }
                else { modelSelect.value = 'custom'; customModelInput.value = mod; customModelInput.classList.remove('hidden'); }
            } else if (currentProv === 'groq') {
                apiKeyInput.value = data.groqApiKey || '';
                let mod = data.groqModel || 'llama-3.3-70b-versatile';
                let exists = MODEL_OPTIONS.groq.find(o => o.val === mod);
                if (exists) { modelSelect.value = mod; customModelInput.classList.add('hidden'); }
                else { modelSelect.value = 'custom'; customModelInput.value = mod; customModelInput.classList.remove('hidden'); }
            } else if (currentProv === 'hyperbolic') {
                apiKeyInput.value = data.hyperbolicApiKey || '';
                let mod = data.hyperbolicModel || 'deepseek-ai/DeepSeek-V3-0324';
                let exists = MODEL_OPTIONS.hyperbolic.find(o => o.val === mod);
                if (exists) { modelSelect.value = mod; customModelInput.classList.add('hidden'); }
                else { modelSelect.value = 'custom'; customModelInput.value = mod; customModelInput.classList.remove('hidden'); }
            } else if (currentProv === 'cerebras') {
                apiKeyInput.value = data.cerebrasApiKey || '';
                let mod = data.cerebrasModel || 'llama-3.3-70b';
                let exists = MODEL_OPTIONS.cerebras.find(o => o.val === mod);
                if (exists) { modelSelect.value = mod; customModelInput.classList.add('hidden'); }
                else { modelSelect.value = 'custom'; customModelInput.value = mod; customModelInput.classList.remove('hidden'); }
            }

            showSetupView(true);
        });
    });

    clearChatBtn.addEventListener('click', () => {
        chatHistory = [];
        pageContext = null;
        activeMemory = null;
        agentTaskLog = [];
        agentSession = null;
        chatContainer.innerHTML = '';
        chrome.storage.local.remove(['chatHistory', 'pageContext']);
        addMessage('Chat cleared. Memory wiped.', 'ai');
    });

    backToChatBtn.addEventListener('click', () => showMainView());

    analyzeBtn.addEventListener('click', () => {
        if (isProcessing) return;
        handleAnalyzeRequest();
    });

    askBtn.addEventListener('click', () => {
        if (isProcessing) return;
        handleUserQuestion();
    });

    promptInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!isProcessing) handleUserQuestion();
        }
    });

    stopBtn.addEventListener('click', () => {
        agentStopped = true;
        stopStreaming();
        if (abortController) {
            abortController.abort();
            abortController = null;
        }
        chrome.runtime.sendMessage({ action: "abortLLM" });
        thoughtDisplay.clearAll();
        thoughtDisplay.addThought('Agent stopped by user', 'error');
        addMessage('⏹️ Agent stopped.', 'ai');
        stopLoading();
    });

    // ========================================================================
    // CORE HANDLERS
    // ========================================================================

    function initialize() {
        chrome.storage.local.get(['activeProvider', 'geminiApiKey', 'openRouterApiKey', 'groqApiKey', 'hyperbolicApiKey', 'cerebrasApiKey', 'openaiCompatibleApiKey', 'openaiCompatibleEndpoint', 'systemPrompt'], (result) => {
            activeProvider = result.activeProvider || 'gemini';

            let hasKey = false;
            if (activeProvider === 'gemini' && result.geminiApiKey) hasKey = true;
            if (activeProvider === 'openrouter' && result.openRouterApiKey) hasKey = true;
            if (activeProvider === 'groq' && result.groqApiKey) hasKey = true;
            if (activeProvider === 'hyperbolic' && result.hyperbolicApiKey) hasKey = true;
            if (activeProvider === 'cerebras' && result.cerebrasApiKey) hasKey = true;
            // For openai_compatible, endpoint is required but key can be optional (for local LLMs)
            if (activeProvider === 'openai_compatible' && result.openaiCompatibleEndpoint) hasKey = true;

            if (hasKey) {
                showMainView();
                loadChatHistory();
                setMode('chat', true);
            } else {
                updateUIForProvider(activeProvider);
                updateVisionUIForProvider('gemini');
                showSetupView(false);
            }
        });
    }

    function setMode(nextMode, silent = false) {
        mode = nextMode;
        const isAgent = mode === 'agent';
        tabChatBtn.classList.toggle('active', !isAgent);
        tabAgentBtn.classList.toggle('active', isAgent);
        tabChatBtn.setAttribute('aria-selected', String(!isAgent));
        tabAgentBtn.setAttribute('aria-selected', String(isAgent));
        analyzeBtn.disabled = isAgent;
        if (!silent) {
            if (isAgent) {
                addMessage('Agent mode enabled. Tell me what to do and I will navigate and execute it.', 'ai');
            } else {
                addMessage('Chat mode enabled. Ask questions or analyze the current page.', 'ai');
            }
        }
    }

    function updateUIForProvider(provider) {
        modelSelect.innerHTML = '';
        const options = MODEL_OPTIONS[provider] || [];
        options.forEach(opt => {
            const el = document.createElement('option');
            el.value = opt.val;
            el.textContent = opt.text;
            modelSelect.appendChild(el);
        });
        customModelInput.classList.add('hidden');

        // Show/hide custom endpoint input for OpenAI Compatible
        if (customEndpointGroup) {
            if (provider === 'openai_compatible') {
                customEndpointGroup.classList.remove('hidden');
            } else {
                customEndpointGroup.classList.add('hidden');
            }
        }

        if (provider === 'gemini') { getKeyLink.href = 'https://aistudio.google.com/app/apikey'; apiKeyInput.placeholder = 'Paste Gemini API Key...'; }
        else if (provider === 'openrouter') { getKeyLink.href = 'https://openrouter.ai/keys'; apiKeyInput.placeholder = 'Paste OpenRouter API Key...'; }
        else if (provider === 'groq') { getKeyLink.href = 'https://console.groq.com/keys'; apiKeyInput.placeholder = 'Paste Groq API Key...'; }
        else if (provider === 'hyperbolic') { getKeyLink.href = 'https://app.hyperbolic.ai/'; apiKeyInput.placeholder = 'Paste Hyperbolic API Key...'; }
        else if (provider === 'cerebras') { getKeyLink.href = 'https://cloud.cerebras.ai/'; apiKeyInput.placeholder = 'Paste Cerebras API Key...'; }
        else if (provider === 'openai_compatible') {
            getKeyLink.href = '#';
            apiKeyInput.placeholder = 'API Key (or "sk-xxx" for local)';
            // Show custom model input by default for openai_compatible
            customModelInput.classList.remove('hidden');
            customModelInput.placeholder = 'Model ID (e.g., llama3.2, gpt-4o)';
        }

        chrome.storage.local.get(['geminiApiKey', 'openRouterApiKey', 'groqApiKey', 'hyperbolicApiKey', 'cerebrasApiKey', 'openaiCompatibleApiKey', 'openaiCompatibleModel', 'openaiCompatibleEndpoint'], (res) => {
            if (provider === 'gemini') apiKeyInput.value = res.geminiApiKey || '';
            else if (provider === 'openrouter') apiKeyInput.value = res.openRouterApiKey || '';
            else if (provider === 'groq') apiKeyInput.value = res.groqApiKey || '';
            else if (provider === 'hyperbolic') apiKeyInput.value = res.hyperbolicApiKey || '';
            else if (provider === 'cerebras') apiKeyInput.value = res.cerebrasApiKey || '';
            else if (provider === 'openai_compatible') {
                apiKeyInput.value = res.openaiCompatibleApiKey || 'sk-local';
                if (res.openaiCompatibleModel) {
                    modelSelect.value = 'custom';
                    customModelInput.value = res.openaiCompatibleModel;
                }
                if (res.openaiCompatibleEndpoint && customEndpointInput) {
                    customEndpointInput.value = res.openaiCompatibleEndpoint;
                }
            }
        });
    }

    function updateVisionUIForProvider(provider) {
        visionModelSelect.innerHTML = '';
        const visionOptions = VISION_MODELS[provider] || [];
        visionOptions.forEach(opt => {
            const el = document.createElement('option');
            el.value = opt.val;
            el.textContent = opt.text;
            visionModelSelect.appendChild(el);
        });
        visionCustomModelInput.classList.add('hidden');

        // Show/hide vision custom endpoint input
        if (visionCustomEndpointGroup) {
            if (provider === 'openai_compatible') {
                visionCustomEndpointGroup.classList.remove('hidden');
            } else {
                visionCustomEndpointGroup.classList.add('hidden');
            }
        }

        if (provider === 'gemini') { visionGetKeyLink.href = 'https://aistudio.google.com/app/apikey'; visionApiKeyInput.placeholder = 'Paste Gemini API Key...'; }
        else if (provider === 'openrouter') { visionGetKeyLink.href = 'https://openrouter.ai/keys'; visionApiKeyInput.placeholder = 'Paste OpenRouter API Key...'; }
        else if (provider === 'groq') { visionGetKeyLink.href = 'https://console.groq.com/keys'; visionApiKeyInput.placeholder = 'Paste Groq API Key...'; }
        else if (provider === 'hyperbolic') { visionGetKeyLink.href = 'https://app.hyperbolic.ai/'; visionApiKeyInput.placeholder = 'Paste Hyperbolic API Key...'; }
        else if (provider === 'cerebras') { visionGetKeyLink.href = 'https://cloud.cerebras.ai/'; visionApiKeyInput.placeholder = 'Paste Cerebras API Key...'; }
        else if (provider === 'openai_compatible') {
            visionGetKeyLink.href = '#';
            visionApiKeyInput.placeholder = 'API Key (or "sk-xxx" for local)';
            visionCustomModelInput.classList.remove('hidden');
            visionCustomModelInput.placeholder = 'Vision Model ID (e.g., gpt-4o, llava)';
        }

        // Load saved values for this vision provider
        chrome.storage.local.get(['visionApiKey', 'visionCustomEndpoint'], (res) => {
            if (provider === 'openai_compatible') {
                if (res.visionCustomEndpoint && visionCustomEndpointInput) {
                    visionCustomEndpointInput.value = res.visionCustomEndpoint;
                }
            }
        });
    }

    async function handleAnalyzeRequest() {
        if (mode === 'agent') {
            addMessage('Analyze Page is disabled in Agent mode. Ask me to perform an action instead.', 'ai');
            return;
        }
        agentStopped = false;
        startLoading();
        try {
            const tab = await getActiveTab();
            tabId = tab.id;

            addMessage('Extracting page content...', 'user');

            pageContext = await extractPageContent();

            const prompt = `I am providing the content of the current webpage titled "${pageContext.title}" (URL: ${pageContext.url}).
Page Content:
${pageContext.content}
Instruction: Acknowledge that you have read the page and are ready for questions. Brief response only.`;

            chatHistory = [];
            chrome.storage.local.remove('chatHistory');

            const response = await callLLM(prompt);
            addMessage(response, 'ai');
            saveChatState();
        } catch (err) {
            addMessage(`Error: ${err.message}`, 'ai');
        } finally {
            stopLoading();
        }
    }

    async function handleUserQuestion(overrideQuestion = null) {
        const question = overrideQuestion || promptInput.value.trim();
        if (!question) return;

        agentStopped = false;

        if (!overrideQuestion) {
            promptInput.value = '';
            lastUserPrompt = question;
        }

        const route = routeComplexity(question);

        if (route === 'qa') {
            addMessage(question, 'user');
            startLoading();
            try {
                try { pageContext = await extractPageContent(); } catch (e) { }
                const answer = await callAssistantQA({ goal: question });
                stopLoading();
                addStreamingMessage(answer, () => {
                    saveChatState();
                });
            } catch (err) {
                stopLoading();
                addMessage(`Error: ${err.message}`, 'ai');
            }
        } else {
            addMessage(question, 'user');
            await runAgentSession(question);
        }
    }

    // ========================================================================
    // HELPERS (preserved from original)
    // ========================================================================

    function getVisionElementLabel(visionId) {
        if (!pageContext?.visionElements) return null;
        const el = pageContext.visionElements.find(e => e.id === visionId || e.id === String(visionId) || String(e.id) === String(visionId));
        if (!el) return null;
        if (el.text) return el.text;
        if (el.description) return el.description;
        if (el.logo_description) return el.logo_description;
        return null;
    }

    function getElementLabel(targetId) {
        if (!pageContext || !pageContext.interactiveMap) return null;
        const lines = pageContext.interactiveMap.split('\n');
        for (const line of lines) {
            const idMatch = line.match(/^\[(\d+)\]/);
            if (idMatch && idMatch[1] === String(targetId)) {
                const labelMatch = line.match(/"([^"]+)"/);
                return labelMatch ? labelMatch[1] : null;
            }
        }
        return null;
    }

    async function sendToContentScript(targetTabId, message, maxRetries = 3) {
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
                try {
                    await chrome.scripting.executeScript({
                        target: { tabId: targetTabId },
                        files: ['content.js']
                    });
                } catch (e) { }

                await new Promise(r => setTimeout(r, attempt === 0 ? 100 : 800));

                const res = await new Promise((resolve, reject) => {
                    chrome.tabs.sendMessage(targetTabId, message, (response) => {
                        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
                        else resolve(response);
                    });
                });
                return res;
            } catch (e) {
                const isBfcache = e.message.includes('back/forward cache') ||
                    e.message.includes('Receiving end does not exist') ||
                    e.message.includes('message channel is closed');
                if (isBfcache && attempt < maxRetries - 1) {
                    await waitForPageReady();
                    await new Promise(r => setTimeout(r, 1000));
                    continue;
                }
                throw e;
            }
        }
    }

    async function executeActionWithRetry(targetTabId, command) {
        try {
            const res = await sendToContentScript(targetTabId, { action: "executeAction", data: command });
            return res || { success: false, error: "No response" };
        } catch (e) {
            return { success: false, error: e.message };
        }
    }

    async function executeCoordinateAction(targetTabId, command) {
        try {
            const res = await sendToContentScript(targetTabId, { action: "executeActionAtCoordinates", data: command });
            return res || { success: false, error: "No response" };
        } catch (e) {
            return { success: false, error: e.message };
        }
    }

    async function waitForPageReady(maxWaitMs = 10000) {
        const startTime = Date.now();
        while (Date.now() - startTime < maxWaitMs) {
            if (agentStopped) throw new Error("Request stopped");
            try {
                const tab = await getActiveTab();
                if (tab.status === 'complete') return tab;
            } catch (e) { }
            await new Promise(r => setTimeout(r, 500));
        }
        return await getActiveTab();
    }

    function addMessage(text, sender, save = true) {
        const msgDiv = document.createElement('div');
        msgDiv.classList.add('message', sender === 'user' ? 'user-message' : 'ai-message');

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('message-content');

        if (sender === 'ai') {
            contentDiv.innerHTML = formatMarkdown(text);
        } else {
            if (/[\u0600-\u06FF]/.test(text)) {
                contentDiv.style.direction = 'rtl';
                contentDiv.style.textAlign = 'right';
            }
            contentDiv.textContent = text;
        }

        msgDiv.appendChild(contentDiv);
        chatContainer.appendChild(msgDiv);
        scrollToBottom();

        if (save) saveChatState();
        return msgDiv;
    }

    let streamingInterval = null;
    let isStreaming = false;

    function addStreamingMessage(text, onComplete) {
        const msgDiv = document.createElement('div');
        msgDiv.classList.add('message', 'ai-message');

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('message-content', 'streaming-content');

        if (/[\u0600-\u06FF]/.test(text)) {
            contentDiv.style.direction = 'rtl';
            contentDiv.style.textAlign = 'right';
        }

        msgDiv.appendChild(contentDiv);
        chatContainer.appendChild(msgDiv);

        // Scroll to show the BEGINNING of the new message
        msgDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });

        const words = text.split(' ');
        let currentIndex = 0;
        isStreaming = true;
        let skipped = false;

        const streamSpeed = Math.max(15, Math.min(50, 800 / words.length));

        const skipStreaming = () => {
            if (!skipped && isStreaming) {
                skipped = true;
                clearInterval(streamingInterval);
                streamingInterval = null;
                isStreaming = false;
                contentDiv.innerHTML = formatMarkdown(text);
                contentDiv.classList.remove('streaming-content');
                saveChatState();
                if (onComplete) onComplete();
            }
        };

        msgDiv.addEventListener('click', skipStreaming);

        streamingInterval = setInterval(() => {
            if (agentStopped || !isStreaming || skipped) {
                clearInterval(streamingInterval);
                streamingInterval = null;
                isStreaming = false;
                if (!skipped) {
                    contentDiv.innerHTML = formatMarkdown(text);
                    contentDiv.classList.remove('streaming-content');
                }
                return;
            }

            if (currentIndex < words.length) {
                const partialText = words.slice(0, currentIndex + 1).join(' ');
                contentDiv.innerHTML = formatMarkdown(partialText);
                currentIndex++;
                // No auto-scroll - user controls where they read
            } else {
                clearInterval(streamingInterval);
                streamingInterval = null;
                isStreaming = false;
                contentDiv.classList.remove('streaming-content');
                msgDiv.removeEventListener('click', skipStreaming);
                saveChatState();
                if (onComplete) onComplete();
            }
        }, streamSpeed);

        return msgDiv;
    }

    function stopStreaming() {
        isStreaming = false;
        if (streamingInterval) {
            clearInterval(streamingInterval);
            streamingInterval = null;
        }
    }

    function addThoughtMessage(text) {
        const msgDiv = document.createElement('div');
        msgDiv.classList.add('message', 'ai-message', 'thought-message'); // Custom class for styling if needed

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('message-content');
        contentDiv.style.opacity = '0.98';
        contentDiv.style.fontStyle = 'italic';
        contentDiv.style.whiteSpace = 'pre-wrap';
        contentDiv.style.borderLeft = '3px solid #a78bfa';

        contentDiv.innerHTML = formatMarkdown(`🧠 ${text}`);

        msgDiv.appendChild(contentDiv);
        chatContainer.appendChild(msgDiv);
        scrollToBottom();

        return msgDiv;
    }

    function formatMarkdown(text) {
        let formatted = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

        let style = '';
        if (/[\u0600-\u06FF]/.test(text)) {
            style = 'style="direction: rtl; text-align: right;"';
        }

        formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');
        formatted = formatted.replace(/\*(.*?)\*/g, '<i>$1</i>');
        formatted = formatted.replace(/^### (.*$)/gm, '<h3>$1</h3>');
        formatted = formatted.replace(/^## (.*$)/gm, '<h2>$1</h2>');
        formatted = formatted.replace(/^# (.*$)/gm, '<h1>$1</h1>');
        formatted = formatted.replace(/`(.*?)`/g, '<code>$1</code>');
        formatted = formatted.replace(/((?:^\* .*$\n?)+)/gm, (match) => {
            const items = match.trim().split('\n').map(line => {
                return '<li>' + line.replace(/^\* /, '') + '</li>';
            }).join('');
            return '<ul>' + items + '</ul>';
        });
        formatted = formatted.replace(/((?:^- .*$\n?)+)/gm, (match) => {
            const items = match.trim().split('\n').map(line => {
                return '<li>' + line.replace(/^- /, '') + '</li>';
            }).join('');
            return '<ul>' + items + '</ul>';
        });
        formatted = formatted.replace(/\n/g, '<br>');

        return `<div ${style}>${formatted}</div>`;
    }

    function startLoading() {
        isProcessing = true;
        abortController = new AbortController();
        loadingIndicator.classList.remove('hidden');
        stopBtn.classList.remove('hidden');
        askBtn.disabled = true;
        analyzeBtn.disabled = true;
        scrollToBottom(true);
    }

    function stopLoading() {
        isProcessing = false;
        abortController = null;
        loadingIndicator.classList.add('hidden');
        stopBtn.classList.add('hidden');
        askBtn.disabled = false;
        analyzeBtn.disabled = mode === 'agent';
        scrollToBottom(true);
        promptInput.focus();
        updateStatus("Ready");
    }

    function scrollToBottom(force = false) {
        const isNearBottom = chatContainer.scrollHeight - chatContainer.scrollTop - chatContainer.clientHeight < 150;

        if (force || isNearBottom) {
            chatContainer.scrollTo({
                top: chatContainer.scrollHeight,
                behavior: 'smooth'
            });
        }
    }

    function scrollToBottomInstant() {
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    function getActiveTab() {
        return new Promise((resolve, reject) => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs && tabs[0]) resolve(tabs[0]);
                else reject(new Error("No active tab"));
            });
        });
    }

    async function captureScreenshot() {
        try {
            const tab = await getActiveTab();
            const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
            return dataUrl.split(',')[1];
        } catch (e) {
            console.error("Screenshot failed:", e);
            return null;
        }
    }

    async function extractPageContent() {
        const tab = await getActiveTab();
        if (!tab.url.startsWith('http')) throw new Error("Cannot analyze system pages.");

        if (tab.status !== 'complete') {
            addMessage("⏳ Page is loading...", 'ai', false);
            await new Promise(r => setTimeout(r, 3000));
            if (agentStopped) throw new Error("Request stopped");
            let updatedTab = await chrome.tabs.get(tab.id);
            if (updatedTab.status !== 'complete') {
                await new Promise(r => setTimeout(r, 7000));
                if (agentStopped) throw new Error("Request stopped");
                updatedTab = await chrome.tabs.get(tab.id);
            }
            if (updatedTab.status !== 'complete') {
                throw new Error("Page failed to load. Please refresh and try again.");
            }
        }

        try {
            await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['content.js']
            });
        } catch (injectErr) {
            console.log("Script injection note:", injectErr.message);
        }

        try {
            await new Promise(r => setTimeout(r, 500));

            const sendMessage = async (msg) => {
                return new Promise((res, rej) => {
                    chrome.tabs.sendMessage(tab.id, msg, (response) => {
                        if (chrome.runtime.lastError) rej(chrome.runtime.lastError);
                        else res(response);
                    });
                });
            };

            await sendMessage({ action: "showOverlays" });
            await new Promise(r => setTimeout(r, 200));

            let screenshot = null;
            if (modelSupportsImages()) {
                screenshot = await captureScreenshot();
            }

            const contentData = await sendMessage({ action: "getMapAndHide" });

            if (contentData && contentData.content) {
                contentData.screenshot = screenshot;
                return contentData;
            } else {
                throw new Error("Empty content received");
            }
        } catch (e) {
            console.log("Content extraction failed:", e.message);
            try { chrome.tabs.sendMessage(tab.id, { action: "getMapAndHide" }); } catch (cleanupErr) { }
            if (e.message.includes("Receiving end does not exist")) {
                throw new Error("Could not connect to page. Please refresh the page and try again.");
            }
            if (e.message.includes("Cannot access contents of url")) {
                throw new Error("Cannot analyze this type of page.");
            }
            throw e;
        }
    }

    function saveChatState() {
        chrome.storage.local.set({
            chatHistory: chatHistory,
            pageContext: pageContext
        });
    }

    async function loadChatHistory() {
        try {
            const tab = await getActiveTab();
            chrome.storage.local.get(['chatHistory', 'pageContext'], (result) => {
                if (result.chatHistory) {
                    chatHistory = result.chatHistory;
                    chatContainer.innerHTML = '';
                    chatHistory.forEach(msg => {
                        const role = msg.role === 'model' ? 'ai' : 'user';
                        const text = msg.parts[0].text;
                        if (!text.startsWith("System Instruction") && !text.startsWith("I am providing the content") && !text.startsWith("Current web page:")) {
                            addMessage(text, role, false);
                        }
                    });
                    if (chatHistory.length > 0) scrollToBottom();
                }

                if (result.pageContext) {
                    pageContext = result.pageContext;
                } else {
                    if (!result.chatHistory || result.chatHistory.length === 0) {
                        chatContainer.innerHTML = `
                         <div class="message ai-message">
                            <div class="message-content">
                            Hello! I'm ready. Click <b>Analyze Page</b> or ask me anything!
                            </div>
                        </div>`;
                    }
                }
            });
        } catch (e) {
            console.log("Non-standard tab or error", e);
        }
    }

    function getOptimizedHistory(fullHistory) {
        const maxUserMessages = 10;
        const conversation = fullHistory.filter(msg => {
            const text = msg.parts ? msg.parts[0].text : (msg.content || "");
            return !text.startsWith("System Instruction:") &&
                !text.startsWith("System Notice:") &&
                !text.startsWith("Context:") &&
                !text.startsWith("CURRENT PAGE CONTEXT:") &&
                !text.startsWith("Current web page:") &&
                !text.startsWith("I am providing the content") &&
                !text.startsWith("Steps completed so far");
        });

        const maxTotal = maxUserMessages * 2;
        if (conversation.length > maxTotal) {
            return conversation.slice(-maxTotal);
        }
        return conversation;
    }

    // View Switching
    function showSetupView(showBack = false) {
        viewSetup.classList.remove('hidden');
        viewMain.classList.add('hidden');
        if (showBack) backToChatBtn.classList.remove('hidden');
        else backToChatBtn.classList.add('hidden');
    }

    function showMainView() {
        viewSetup.classList.add('hidden');
        viewMain.classList.remove('hidden');
        promptInput.focus();
    }

    function showSetupStatus(msg, type) {
        setupStatus.textContent = msg;
        setupStatus.style.color = type === 'error' ? '#ef4444' : '#22c55e';
    }

});
