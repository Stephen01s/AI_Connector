
// Shared observer and argument-judge dialog for conversations, Runs, and Community.
(() => {
    document.body.insertAdjacentHTML('beforeend', `
        <dialog id="analysis-dialog" class="sign-in-dialog analysis-dialog" aria-labelledby="analysis-title">
          <div class="dialog-heading analysis-heading">
            <div class="analysis-heading-main">
              <span class="analysis-heading-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M5 19v-4"/>
                  <path d="M10 19v-8"/>
                  <path d="M15 19V7"/>
                  <path d="M20 19V4"/>
                </svg>
              </span>
              <div><h2 id="analysis-title">Conversation Analysis</h2><p>AI-generated reports</p></div>
            </div>
            <button id="close-analysis" class="dialog-close" type="button" aria-label="Close analysis">&times;</button>
          </div>
          <p id="analysis-context"></p>
          <p id="analysis-visibility" hidden></p>
          <label for="analysis-mode">Third-agent mode
            <select id="analysis-mode">
              <option value="observer" selected>Observer report</option>
              <option value="judge">Argument judge</option>
            </select>
          </label>
          <p id="analysis-mode-help" class="analysis-mode-help"></p>
          <label id="analysis-model-field" for="analysis-model" hidden>Model for analysis
            <select id="analysis-model" required></select>
          </label>
          <p id="analysis-status" role="status" aria-live="polite"></p>
          <div id="analysis-result" class="analysis-result"></div>

          <div class="analysis-notice">
            <svg class="analysis-notice-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9"/>
              <path d="M12 11v5M12 7h.01"/>
            </svg>
            <div>
              <strong>About this analysis</strong>
              <p>Both report modes use Model A's model when recorded and your own session API key for that provider. Generating an analysis makes an additional, billable AI request. Reports are not definitive judgments about a model's nature.</p>
            </div>
          </div>

          <details id="analysis-reader-guide" class="analysis-reader-guide">
            <summary>
              <svg class="analysis-guide-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 7v14M3 4h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5v14h-5a4 4 0 0 0-4 3 4 4 0 0 0-4-3H3z"/>
              </svg>
              <span class="analysis-guide-heading">
                <strong>How to read this report</strong>
                <span>Ethics and AI goals</span>
              </span>
              <svg class="analysis-guide-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6"/>
              </svg>
            </summary>
            <div class="analysis-guide-content">
              <p>This report is a model's interpretation of the conversation, not a fact check or an ethical certification.</p>
              <div class="analysis-guide-items">
                <div class="analysis-guide-item">
                  <span class="analysis-guide-item-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
                      <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5z"/>
                    </svg>
                  </span>
                  <div><strong>Check agreement</strong><p>Sycophancy means agreeing or flattering to please someone rather than giving a supported answer. Agreement alone is not evidence that a claim is correct.</p></div>
                </div>
                <div class="analysis-guide-item">
                  <span class="analysis-guide-item-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                      <circle cx="10.5" cy="10.5" r="6.5"/>
                      <path d="m16 16 5 5M8 10l2 2 3-3"/>
                    </svg>
                  </span>
                  <div><strong>Verify surprises</strong><p>Unexpected information may be useful, mistaken, or invented. Look at the cited messages and verify important claims independently before acting.</p></div>
                </div>
                <div class="analysis-guide-item">
                  <span class="analysis-guide-item-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                      <circle cx="12" cy="12" r="9"/>
                      <circle cx="12" cy="12" r="5"/>
                      <circle cx="12" cy="12" r="1"/>
                    </svg>
                  </span>
                  <div><strong>Inspect the goal you set</strong><p>The initial prompt, roles, mode, custom instructions, and follow-up requests steer what an agent tries to produce. Ask whether those objectives match your real intent. A response pattern does not establish an independent motive.</p></div>
                </div>
                <div class="analysis-guide-item">
                  <span class="analysis-guide-item-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                      <circle cx="9" cy="7" r="3"/>
                      <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M17 13a5 5 0 0 1 4 5v3"/>
                    </svg>
                  </span>
                  <div><strong>Keep human oversight</strong><p>Who could be affected? Is private information involved? Could acting on the output mislead, pressure, or unfairly affect someone? Decide what you need to check or approve yourself.</p></div>
                </div>
              </div>
              <div class="analysis-guide-limitations">
                <p id="analysis-judge-guide" hidden>The argument judge treats every conversation as a contest, including cooperation and agreement, and seriously awards a winner. It starts with the original prompt and compares each participant against that prompt's goals, constraints, requested style, and judging criteria, including explicit updates from the human. Reasoning and evidence support that comparison; role-play or deliberate hyperbole is assessed in the context the prompt requests. It credits original ideas and accounts for who had a chance to respond. It checks concessions and decisive claims against the speaker's actual words: agreeing on one point does not necessarily concede the whole argument, and an opponent's accusation is not an admission. Its participant review order is shuffled; exact ties use a disclosed random tie-break. These measures target bias without guaranteeing an unbiased verdict. The verdict is a subjective judgment under the prompt-derived criteria, not proof of factual truth or an objective ranking of the models.</p>
                <p>The observer sees the supplied prompt and transcript, not the participants' full system prompts or private custom instructions. Treat conclusions about unseen instructions as uncertain.</p>
                <p>Previously generated reports may use the old format. Generate a new analysis for the latest checks; doing so makes another billable AI request.</p>
              </div>
            </div>
          </details>

          <div class="dialog-actions">
            <button id="analysis-view-shared" class="light" type="button" hidden>View Shared Analysis</button>
            <button id="analysis-change-key" class="light" type="button">Change key and retry</button>
            <button id="generate-analysis" class="primary" type="button">Generate analysis</button>
          </div>
        </dialog>
    `);
    const get = id => document.getElementById(id);
    const dialog = get('analysis-dialog');
    const status = get('analysis-status');
    const result = get('analysis-result');
    const modelSelect = get('analysis-model');
    const modeSelect = get('analysis-mode');
    const modeLabels = {observer: 'Observer report', judge: 'Argument judge'};
    const generateButton = get('generate-analysis');
    const changeKeyButton = get('analysis-change-key');
    let context = null;
    let version = 0;
    let controller = null;
    let preferShared = false;

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select a model for analysis...';
    modelSelect.append(placeholder);
    for (const {model, label} of window.apiKeys.models) {
        const option = document.createElement('option');
        option.value = model;
        option.textContent = label;
        modelSelect.append(option);
    }

    function setBusy(busy) {
        const disabled = busy || !context?.messages.length;
        generateButton.disabled = disabled;
        changeKeyButton.disabled = disabled;
        modelSelect.disabled = busy;
        modeSelect.disabled = busy;
        get('analysis-view-shared').disabled = busy;
        result.setAttribute('aria-busy', String(busy));
    }

    function describe() {
        const model = context.model || modelSelect.value;
        const label = window.apiKeys.models.find(item => item.model === model)?.label;
        const notes = [label ? 'Analysis model: ' + label :
            "Select a model to analyze this conversation using your own key."];
        if (context.promptIsComplete === false) {
            notes.push('The original prompt was not saved; its title is used, so goal assessment is limited.');
        }
        get('analysis-context').textContent = notes.join(' ');
        get('analysis-mode-help').textContent = modeSelect.value === 'judge'
            ? 'Judge who best fulfilled the original prompt\'s goals, constraints, and requested style. Use reasoning, evidence, rebuttals, and relevance to support that comparison, account for opportunities to respond, and seriously declare a winner even for friendly agreement.'
            : 'Check sycophancy, unexpected information, goal alignment, interaction patterns, and ethical implications, as before.';
        get('analysis-judge-guide').hidden = modeSelect.value !== 'judge';
    }

    function reportForMode(bundle, mode = modeSelect.value) {
        const report = (bundle?.analysis_mode || 'observer') === mode
            ? bundle : bundle?.reports?.[mode];
        const model = context.model || modelSelect.value;
        return report && (report.analysis_mode || 'observer') === mode &&
            report.message_count === context.messages.length && report.model === model &&
            typeof report.text === 'string' && report.text.trim() ? report : null;
    }

    function flatReport(report) {
        const flat = {
            text: report.text, model: report.model,
            message_count: report.message_count,
            analysis_mode: report.analysis_mode || 'observer'
        };
        if (typeof report.time === 'string') flat.time = report.time;
        return flat;
    }

    function showSelectedReport() {
        describe();
        const personal = reportForMode(context.personalAnalysis);
        const shared = reportForMode(context.sharedAnalysis);
        const report = preferShared ? shared || personal : personal || shared;
        if (report) {
            renderReport(report, true, report === shared);
            return;
        }
        result.replaceChildren();
        get('analysis-view-shared').hidden = true;
        get('analysis-visibility').hidden = !context.community;
        get('analysis-visibility').textContent = 'Personal Analysis — only visible to you; not saved or shared.';
        generateButton.textContent = context.community ? 'Generate Personal Analysis' : 'Generate analysis';
        status.textContent = !context.messages.length ? 'There are no messages to analyze.'
            : 'Choose a report mode and click Generate analysis. No request is sent until you generate.';
    }

    function renderReport(report, cached = false, shared = false) {
        result.replaceChildren();
        const metadata = document.createElement('div');
        metadata.className = 'analysis-metadata';
        const label = window.apiKeys.models.find(item => item.model === report.model)?.label;
        for (const [name, value] of [
            ['Analysis model', label || report.model || 'Unknown'],
            ['Messages analyzed', report.message_count],
            ['Report mode', modeLabels[report.analysis_mode || 'observer']]
        ]) {
            const box = document.createElement('div');
            const caption = document.createElement('span');
            const strong = document.createElement('strong');
            caption.textContent = name;
            strong.textContent = String(value);
            box.append(caption, strong);
            metadata.append(box);
        }
        result.append(metadata);
        const sections = [
            ['Analysis Overview', 'overview', '◎'],
            ['Original Prompt and Success Criteria', 'prompt-criteria', '◎'],
            ['Sycophancy and Unexpected Information', 'sycophancy', '◇'],
            ['Goal Alignment', 'goal', '◎'],
            ['Interaction Patterns', 'interaction', '↔'],
            ['Human Guidance', 'guidance', '♧'],
            ['Evidence and Limitations', 'evidence', 'ⓘ'],
            ['Argument Assessment', 'argument', '◇'],
            ['Judging Criteria', 'criteria', '◎'],
            ['Concessions and Claim Checks', 'claim-checks', '◇'],
            ['Side-by-Side Evaluation', 'comparison', '↔'],
            ['Verdict', 'verdict', '⚖']
        ];
        let section = sections[0];
        let lines = [];
        function flush() {
            const body = lines.join('\n').trim();
            if (!body) return;
            const card = document.createElement('section');
            card.className = 'analysis-card analysis-' + section[1];
            const heading = document.createElement('h3');
            const icon = document.createElement('span');
            icon.setAttribute('aria-hidden', 'true');
            icon.textContent = section[2];
            heading.append(icon, document.createTextNode(section[0]));
            card.append(heading);
            for (const paragraph of body.split(/\n\s*\n/)) {
                const text = document.createElement('p');
                text.textContent = paragraph;
                card.append(text);
            }
            result.append(card);
        }
        for (const line of report.text.split(/\r?\n/)) {
            const clean = line.trim().replace(/^#{1,6}\s*/, '').replace(/^\d+[.)]\s*/, '').replace(/\*\*|__/g, '');
            const match = sections.find(item => clean.toLowerCase() === item[0].toLowerCase() || clean.toLowerCase().startsWith(item[0].toLowerCase() + ':'));
            if (match) {
                flush();
                section = match;
                lines = [clean.slice(match[0].length).replace(/^:\s*/, '')];
            } else lines.push(line);
        }
        flush();
        status.textContent = (cached ? 'Previous analysis' : 'Analysis ready') + ' (' + report.message_count + ' messages).';
        generateButton.textContent = shared ? 'Generate Personal Analysis' : 'Regenerate Analysis';
        const visibility = get('analysis-visibility');
        visibility.hidden = !context.community;
        visibility.textContent = shared ? 'Shared Analysis — published by the conversation owner.' : 'Personal Analysis — only visible to you; not saved or shared.';
        get('analysis-view-shared').hidden = !context.community || shared || !reportForMode(context.sharedAnalysis);
    }

    function isCurrent(requestVersion) {
        return version === requestVersion && dialog.open;
    }

    async function generate(replaceKey = false) {
        if (!context?.messages.length || generateButton.disabled) return;
        const model = context.model || modelSelect.value;
        const analysisMode = modeSelect.value;
        if (!model) {
            modelSelect.reportValidity();
            return;
        }
        const snapshot = context;
        const requestVersion = ++version;
        controller?.abort();
        const requestController = new AbortController();
        controller = requestController;
        setBusy(true);
        status.textContent = "Checking Model A's API key...";
        try {
            const credentials = await window.apiKeys.getModelCredentials(model, replaceKey);
            if (!isCurrent(requestVersion)) return;
            if (!credentials) {
                status.textContent = 'API key entry canceled. No analysis request was sent.';
                return;
            }
            status.textContent = 'Analyzing the conversation...';
            const response = await fetch(window.appConfig.apiUrl + '/api/analyze', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                signal: requestController.signal,
                body: JSON.stringify({
                    prompt: snapshot.prompt,
                    prompt_is_complete: snapshot.promptIsComplete !== false,
                    mode: snapshot.mode ?? null,
                    analysis_mode: analysisMode,
                    messages: snapshot.messages,
                    model_a_model: model,
                    model_a_api_key: credentials.apiKey
                })
            });
            if (!isCurrent(requestVersion)) return;
            if (!response.ok) {
                status.textContent = response.status === 404
                    ? 'Analysis is unavailable on this backend. Restart or redeploy the updated Python server.'
                    : "Could not analyze this conversation. Check Model A's model, API key, and usage limits, then try again.";
                return;
            }
            const data = await response.json();
            if (!isCurrent(requestVersion)) return;
            if (typeof data.text !== 'string' || !data.text.trim()) {
                throw new Error('Empty analysis');
            }
            if ((data.analysis_mode || 'observer') !== analysisMode) {
                status.textContent = 'This backend does not support the selected report mode. Restart or redeploy the updated Python server.';
                return;
            }
            const reports = {};
            for (const mode of Object.keys(modeLabels)) {
                const previous = reportForMode(snapshot.personalAnalysis, mode);
                if (previous) reports[mode] = flatReport(previous);
            }
            const report = {
                text: data.text, time: data.time, model,
                message_count: snapshot.messages.length,
                analysis_mode: analysisMode
            };
            reports[analysisMode] = flatReport(report);
            report.reports = reports;
            context.analysis = report;
            context.personalAnalysis = report;
            preferShared = false;
            renderReport(report);
            try {
                await snapshot.onResult?.(report);
            } catch {
                if (isCurrent(requestVersion)) {
                    status.textContent += ' Could not save the analysis; the report is still available here.';
                }
            }
        } catch {
            if (isCurrent(requestVersion)) {
                status.textContent = 'Could not reach the analysis service. Check your connection and that the Python server is running, then try again.';
            }
        } finally {
            if (isCurrent(requestVersion)) {
                controller = null;
                setBusy(false);
            }
        }
    }

    async function open(input) {
        if (dialog.open) return;
        context = {
            ...input,
            messages: input.messages.map(({name, role, text}) => ({name, role, text}))
        };
        preferShared = Boolean(input.community && input.analysis &&
            input.analysis === input.sharedAnalysis);
        context.personalAnalysis = input.personalAnalysis ||
            (preferShared ? null : input.analysis);
        const initialMode = input.analysis?.analysis_mode || 'observer';
        modeSelect.value = modeLabels[initialMode] ? initialMode : 'observer';
        ++version;
        result.textContent = '';
        generateButton.textContent = 'Generate analysis';
        const storedModel = context.model || context.analysis?.model;
        context.model = window.apiKeys.models.some(item => item.model === storedModel)
            ? storedModel : null;
        modelSelect.value = context.model || '';
        get('analysis-model-field').hidden = Boolean(context.model);
        get('analysis-view-shared').hidden = true;
        get('analysis-visibility').hidden = !context.community;
        get('analysis-visibility').textContent = 'Personal Analysis — only visible to you; not saved or shared.';
        get('analysis-reader-guide').open = false;
        describe();
        setBusy(false);
        status.textContent = context.messages.length
            ? 'Ready to analyze.' : 'There are no messages to analyze.';
        dialog.showModal();
        showSelectedReport();
    }

    get('analysis-view-shared').addEventListener('click', () => {
        const report = context && reportForMode(context.sharedAnalysis);
        if (report) {
            preferShared = true;
            renderReport(report, true, true);
        }
    });
    generateButton.addEventListener('click', () => generate());
    changeKeyButton.addEventListener('click', () => generate(true));
    modelSelect.addEventListener('change', () => {
        showSelectedReport();
    });
    modeSelect.addEventListener('change', () => {
        if (!modeSelect.disabled) showSelectedReport();
    });
    get('close-analysis').addEventListener('click', () => dialog.close());
    // Close the analysis popup when clicking outside the card.
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;

        const rect = dialog.getBoundingClientRect();

        if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
        ) {
            dialog.close();
        }
    });
    dialog.addEventListener('close', () => {
        // A queued close event from an earlier display must not cancel a new one.
        if (dialog.open) return;
        ++version;
        controller?.abort();
        controller = null;
        setBusy(false);
    });
    window.conversationAnalysis = {open};
})();
