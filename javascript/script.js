import {
    addDoc, collection, doc, getDoc, serverTimestamp, updateDoc, writeBatch
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { db, usernameSessionKey } from './firebase.js';
import './account.js';

const { getRoleValue, updateModelCards } = window.roleControls;
const API_URL = window.appConfig.apiUrl;

let messages = [];
let activeChatId = null;
let prompts = [];
let currentRun = null;
let isRunning = false;
let savedMessageCount = 0;
let completedTurns = 0;
let currentAnalysis = null;

function formatMessageTime(time) {
    const date = new Date(time);
    // Keep older clock-only values readable during a server redeploy.
    if (Number.isNaN(date.getTime())) return time;
    return date.toLocaleString();
}

function renderMessages(target) {
    if (!target) return;

    const modelNames = new Map();

    target.replaceChildren(...messages.map(([name, role, text, time]) => {
        const message = document.createElement('article');
        message.className = 'run-message';

        const sender = String(name || '').trim();
        const senderRole = String(role || '').trim();

        const isHuman =
            /^(human|user|moderator)$/i.test(sender) ||
            /^(human|user|moderator)$/i.test(senderRole);

        if (isHuman) {
            // Human moderator: Emerald green
            message.classList.add('message-human');
        } else {
            const modelKey = sender || senderRole || 'assistant';

            if (!modelNames.has(modelKey)) {
                modelNames.set(modelKey, modelNames.size);
            }

            // Model A: Midnight blue
            // Model B: Muted purple
            if (modelNames.get(modelKey) % 2 === 1) {
                message.classList.add('message-model-b');
            }
        }

        const byline = document.createElement('div');
        byline.className = 'run-message-byline';
        byline.textContent = role ? name + ' · ' + role : name;

        const content = document.createElement('p');
        content.textContent = text;

        const timestamp = document.createElement('time');
        timestamp.textContent = formatMessageTime(time);

        message.append(byline, content, timestamp);
        return message;
    }));
}

function show(name) {
    document.querySelectorAll('.screen').forEach(screen =>
        screen.classList.remove('active')
    );
    document.querySelector('#' + name + '-screen').classList.add('active');
    window.scrollTo(0, 0);
}

function setRespondingModel(name = '') {
    const indicator = document.querySelector('#responding-model');
    if (!indicator) return;
    indicator.textContent = name ? '◌ ' + name + ' is responding...' : '';
    indicator.hidden = !name;
}

function setRunBusy(busy) {
    isRunning = busy;
    const startButton = document.querySelector('#start-run');
    startButton.disabled = busy;
    startButton.textContent = busy ? 'Running...' : 'Start Run';
    document.querySelector('#send-message').disabled = busy || !currentRun;
    document.querySelector('#message-input').disabled = busy || !currentRun;
    document.querySelector('#analyze-conversation').disabled = busy || !currentRun || !messages.length;
    document.querySelector('#analyze-conversation').textContent =
        currentAnalysis ? 'View analysis' : 'Analyze conversation';
}

renderMessages(document.querySelector('#messages'));
renderMessages(document.querySelector('#review-messages'));
setRunBusy(false);

async function loadPrompts() {
    if (prompts.length) return prompts;
    const response = await fetch('../json/prompts.json');
    if (!response.ok) {
        throw new Error('Could not load prompts');
    }
    const data = await response.json();
    prompts = data.prompts;
    return prompts;
}

async function renderPromptIdeas() {
    const container = document.querySelector('.ideas-content');
    try {
        const allPrompts = await loadPrompts();
        const shuffled = [...allPrompts].sort(() => Math.random() - 0.5);
        const selectedPrompts = shuffled.slice(0, 4);
        container.replaceChildren();
        selectedPrompts.forEach(prompt => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'prompt-idea';

            const text = document.createElement('span');
            text.textContent = prompt;

            const arrow = document.createElement('span');
            arrow.className = 'prompt-idea-arrow';
            arrow.textContent = '›';
            arrow.setAttribute('aria-hidden', 'true');

            button.append(text, arrow);

            button.addEventListener('click', () => {
                const input = document.querySelector('#initial-prompt');
                input.value = prompt;
                input.focus();
            });
            container.appendChild(button);
        });
    } catch (error) {
        container.textContent = 'Could not load prompt ideas.';
        console.error(error);
    }
}

document.querySelector('#random-prompt').addEventListener('click', async () => {
    try {
        const allPrompts = await loadPrompts();
        const randomIndex = Math.floor(Math.random() * allPrompts.length)

        const input = document.querySelector('#initial-prompt');
        input.value = allPrompts[randomIndex];
        input.focus();
    } catch (error) {
        alert('Could not load a random prompt.');
        console.error(error);
    }
});

renderPromptIdeas();

document.querySelectorAll('[data-nav]').forEach(button =>
    button.addEventListener('click', () => {
        if (button.dataset.nav === 'runs') {
            window.location.href = 'runs.html';
        } else if (button.dataset.nav === 'community') {
            window.location.href = 'community.html';
        } else {
            show('setup');
        }
    })
);

document.querySelector('#start-run').addEventListener('click', async () => {
    if (isRunning) return;
    const prompt = document.querySelector('#initial-prompt').value.trim();
    const turns = Number(document.querySelector('#turn-limit').value);
    const mode = document.querySelector('#run-mode').value || null;
    const modelAName = document.querySelector('#model-a-name').value.trim();
    const modelBName = document.querySelector('#model-b-name').value.trim();
    const modelARole = getRoleValue('#model-a-role');
    const modelBRole = getRoleValue('#model-b-role');
    const modelAInstructions = document.querySelector('#model-a-instructions').value.trim();
    const modelBInstructions = document.querySelector('#model-b-instructions').value.trim();

    if (!prompt) {
        alert('Please enter an initial prompt first.');
        return;
    }
    if (!document.querySelector('#turn-limit').reportValidity()) return;

    for (const select of document.querySelectorAll('[data-custom-role-input]')) {
        if (select.value !== 'custom') continue;
        const input = document.getElementById(select.dataset.customRoleInput);
        input.setCustomValidity(input.value.trim() ? '' : 'Please enter a custom role.');
        if (!input.reportValidity()) return;
    }

    setRunBusy(true);
    try {
        const credentials = await window.apiKeys.getRunCredentials();
        if (!credentials) return;
        const [modelA, modelB] = credentials;
        // Keep the run's settings, but read keys from session storage each round.
        currentRun = {
            prompt,
            turns,
            mode,
            model_a_name: modelAName,
            model_b_name: modelBName,
            model_a_role: modelARole,
            model_b_role: modelBRole,
            model_a_instructions: modelAInstructions,
            model_b_instructions: modelBInstructions,
            model_a_model: modelA.model,
            model_b_model: modelB.model
        };
        updateModelCards();
        messages = [];
        currentAnalysis = null;
        activeChatId = null;
        savedMessageCount = 0;
        completedTurns = 0;
        document.querySelector('#message-input').value = '';
        renderMessages(document.querySelector('#messages'));
        renderMessages(document.querySelector('#review-messages'));
        document.querySelector('#run-prompt').textContent = prompt;
        document.querySelector('#run-mode-display').textContent = mode || 'None';
        document.querySelector('#review-mode').textContent = mode || 'None';
        document.querySelector('#turn-status').textContent = 'Run in progress...';
        document.querySelector('#turn-count').textContent = '0 / ' + turns;
        setRespondingModel();
        show('conversation');
        // Paint the conversation screen before starting a slow model request.
        await new Promise(resolve =>
            requestAnimationFrame(() => requestAnimationFrame(resolve))
        );
        await runConversationRound(credentials);
    } catch {
        alert('Could not prepare the run. Refresh the page and try again.');
    } finally {
        setRunBusy(false);
    }
});

async function runConversationRound([modelA, modelB]) {
    currentAnalysis = null;
    const { turns } = currentRun;
    // Each follow-up adds another round to the conversation's AI turn count.
    const targetTurns = completedTurns + turns;
    document.querySelector('#turn-status').textContent = 'Run in progress...';
    document.querySelector('#run-status').textContent = '● Running';
    document.querySelector('#run-status').className = 'status running';
    document.querySelector('#turn-count').textContent = completedTurns + ' / ' + targetTurns;
    setRespondingModel();

    try {
        const response = await fetch(API_URL + '/api/run/stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...currentRun,
                history: messages.map(([name, role, text]) => ({ name, role, text })),
                model_a_api_key: modelA.apiKey,
                model_b_api_key: modelB.apiKey
            })
        });
        if (!response.ok) {
            throw new Error('Could not start the run. Check your model selections and API keys, then try again.');
        }

        if (!response.body) throw new Error('Streaming is not supported by this browser');

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        function handleRunEvent(event) {
            if (event.type === 'error') {
                throw new Error(event.message);
            }
            if (event.type === 'responding') {
                setRespondingModel(completedTurns < targetTurns ? event.name : '');
                return;
            }

            messages.push([
                event.name, event.role, event.text, event.time
            ]);
            completedTurns += 1;
            renderMessages(document.querySelector('#messages'));
            renderMessages(document.querySelector('#review-messages'));
            document.querySelector('#turn-status').textContent =
                event.name + ' responded (' + completedTurns + ' turns)';
            document.querySelector('#turn-count').textContent =
                completedTurns + ' / ' + targetTurns;
            setRespondingModel();
        }

        while (true) {
            const { value, done } = await reader.read();
            buffer += decoder.decode(value || new Uint8Array(), { stream: !done });

            const lines = buffer.split('\n');
            buffer = lines.pop();

            for (const line of lines) {
                if (!line.trim()) continue;
                handleRunEvent(JSON.parse(line));
            }

            if (done) break;
        }

        if (buffer.trim()) {
            handleRunEvent(JSON.parse(buffer));
        }

        document.querySelector('#turn-status').textContent =
            'Run completed (' + completedTurns + ' turns)';
        document.querySelector('#run-status').textContent = '● Completed';
            document.querySelector('#run-status').className = 'status completed';
    } catch (error) {
        setRespondingModel();
        document.querySelector('#turn-status').textContent =
            'Run stopped before completion';
        document.querySelector('#run-status').textContent = '● Stopped';
        document.querySelector('#run-status').className = 'status stopped';
        alert(error.message || 'Could not complete the conversation. Please try again.');
    } finally {
        setRespondingModel();
        // Save visible messages, including partial rounds, without duplicating
        // messages from earlier rounds.
        if (messages.length > savedMessageCount) await saveRun();
    }
}

async function saveRun() {
    const profileId = localStorage.getItem(usernameSessionKey);
    const status = document.querySelector('#turn-status');
    if (!profileId) {
        status.textContent += ' · Sign in to save this run';
        return null;
    }

    try {
        if (!activeChatId) {
            const profile = await getDoc(doc(db, 'users', profileId));
            if (!profile.exists()) {
                status.textContent += ' · Your account profile was not found; sign in again';
                return null;
            }
            const username = profile.data().username || profileId;
            const { prompt } = currentRun;
            const chat = await addDoc(collection(db, 'chats'), {
                userId: profileId,
                username,
                title: prompt,
                preview: messages[0]?.[2]?.slice(0, 120) || '',
                mode: currentRun.mode,
                prompt: currentRun.prompt,
                model_a_model: currentRun.model_a_model,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
            activeChatId = chat.id;
        }

        const batch = writeBatch(db);
        for (const [name, role, text, time] of messages.slice(savedMessageCount)) {
            batch.set(doc(collection(db, 'chats', activeChatId, 'messages')), {
                role: role || 'assistant',
                agentId: name || null,
                content: text || '',
                // A batch shares one server timestamp; retain actual message
                // times so saved conversations stay in chronological order.
                timestamp: new Date(time)
            });
        }
        batch.update(doc(db, 'chats', activeChatId), {
            updatedAt: serverTimestamp(),
            analysis: null
        });
        await batch.commit();
        savedMessageCount = messages.length;
        status.textContent += ' · Saved to your runs';
    } catch (error) {
        console.error('Could not save run to Firestore:', error);
        status.textContent += ' · Could not save to your runs';
        return null;
    }
}

document.querySelector('#message-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (isRunning || !currentRun) return;
    const input = document.querySelector('#message-input');
    if (!input.value.trim()) return;
    const content = input.value.trim();

    setRunBusy(true);
    try {
        const credentials = await window.apiKeys.getRunCredentials([
            currentRun.model_a_model, currentRun.model_b_model
        ]);
        // Leave the draft and transcript unchanged if key entry is canceled.
        if (!credentials) return;
        messages.push(['Human', 'Moderator', content, new Date().toISOString()]);
        renderMessages(document.querySelector('#messages'));
        renderMessages(document.querySelector('#review-messages'));
        input.value = '';
        await runConversationRound(credentials);
    } catch {
        alert('Could not prepare the follow-up. Your message has not been sent.');
    } finally {
        setRunBusy(false);
        input.focus();
    }
});

document.querySelector('#analyze-conversation').addEventListener('click', async () => {
    if (isRunning || !currentRun || !messages.length) return;
    const run = currentRun;
    const messageCount = messages.length;
    await window.conversationAnalysis.open({
        prompt: run.prompt,
        mode: run.mode,
        model: run.model_a_model,
        messages: messages.map(([name, role, text]) => ({name, role, text})),
        analysis: currentAnalysis,
        onResult: async report => {
            if (currentRun !== run || messages.length !== messageCount) return;
            currentAnalysis = report;
            document.querySelector('#analyze-conversation').textContent = 'View analysis';
            if (activeChatId) {
                await updateDoc(doc(db, 'chats', activeChatId), {analysis: report});
            }
        }
    });
});

document.querySelector('#save-local').addEventListener('click', () =>
    alert('Run saved locally.')
);

document.querySelector('#export-json').addEventListener('click', () => {
    const blob = new Blob([
        JSON.stringify({ mode: currentRun?.mode ?? null, messages }, null, 2)
    ], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'jash-run.json';
    link.click();
    URL.revokeObjectURL(url);
});

document.querySelector('#delete-run').addEventListener('click', () => {
    if (confirm('Delete this run?')) show('setup');
});
