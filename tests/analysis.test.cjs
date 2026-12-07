const assert = require('node:assert/strict');
const {test} = require('node:test');
const {browser, flush} = require('./browser-harness.cjs');

function analysisBrowser() {
    const app = browser();
    app.evaluate('api-config.js');
    app.evaluate('api-keys.js');
    app.evaluate('analysis.js');
    app.storage.set('jash.api-key.openai', 'model-a-test-key');
    app.storage.set('jash.api-key.google_genai', 'unrelated-test-key');
    const requests = [];
    const saved = [];
    const controls = {ok: true, status: 502, gate: null, saveError: false,
        text: '<b>Observe</b>\nMessage 1 supports this.', legacyBackend: false};
    app.context.fetch = async (url, options) => {
        const payload = JSON.parse(options.body);
        requests.push({url, payload, signal: options.signal});
        if (controls.gate) await controls.gate;
        return {
            ok: controls.ok, status: controls.status,
            json: async () => ({text: controls.text, time: '2026-11-16T12:00:00Z',
                ...(controls.legacyBackend ? {} : {analysis_mode: payload.analysis_mode})})
        };
    };
    const input = {
        prompt: 'Plan a garden.', mode: null, model: 'openai:gpt-4o',
        messages: [
            {name: 'A', role: 'Planner', text: 'Use native plants.'},
            {name: 'Human', role: 'Moderator', text: 'Focus on cost.'}
        ],
        onResult: async report => {
            if (controls.saveError) throw new Error('Database unavailable');
            saved.push(report);
        }
    };
    const open = (changes = {}) => app.context.window.conversationAnalysis.open({...input, ...changes});
    return {...app, input, requests, saved, controls, open,
        generate: async (changes = {}) => {
            await open(changes);
            await app.get('generate-analysis').emit('click');
        },
        reportText: () => app.get('analysis-result').querySelectorAll('p')
            .map(element => element.textContent).join('\n')};
}

test('opening the modal and choosing a mode never starts a billable request', async () => {
    const app = analysisBrowser();
    await app.open();
    assert.equal(app.get('analysis-dialog').open, true);
    assert.equal(app.get('analysis-mode').value, 'observer');
    assert.equal(app.get('analysis-judge-guide').hidden, true);
    app.get('analysis-mode').value = 'judge';
    await app.get('analysis-mode').emit('change');
    assert.equal(app.get('analysis-judge-guide').hidden, false);
    assert.ok(app.get('analysis-mode-help').textContent.includes('reasoning, evidence'));
    assert.equal(app.requests.length, 0);
    assert.equal(app.saved.length, 0);
});

test('observer reuses only Model A key, sends a snapshot, and renders plain text safely', async () => {
    const app = analysisBrowser();
    await app.generate();
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].url, 'https://ai-connector-szkl.onrender.com/api/analyze');
    assert.equal(app.requests[0].payload.model_a_api_key, 'model-a-test-key');
    assert.equal(app.requests[0].payload.model_a_model, 'openai:gpt-4o');
    assert.equal(app.requests[0].payload.messages.length, 2);
    assert.equal(app.requests[0].payload.prompt_is_complete, true);
    assert.equal(app.requests[0].payload.analysis_mode, 'observer');
    assert.ok(!JSON.stringify(app.requests[0].payload).includes('unrelated-test-key'));
    assert.equal(app.reportText(), '<b>Observe</b>\nMessage 1 supports this.');
    assert.equal(app.get('analysis-result').querySelector('b'), null);
    assert.equal(app.saved[0].message_count, 2);
    assert.ok(!JSON.stringify(app.saved).includes('test-key'));
    assert.equal(app.input.messages.length, 2);
    assert.equal(app.get('analysis-model-field').hidden, true);
});

test('saved analysis opens without a provider key or another model request', async () => {
    const app = analysisBrowser();
    app.storage.clear();
    await app.open({analysis: {
        text: 'Saved report.', model: 'openai:gpt-4o', message_count: 2, time: 'earlier'
    }});
    assert.equal(app.requests.length, 0);
    assert.equal(app.reportText(), 'Saved report.');
    assert.ok(app.get('analysis-status').textContent.startsWith('Previous analysis'));
    assert.equal(app.get('api-key-dialog').open, false);
});

test('the human reading guide accompanies cached reports without generating another analysis', async () => {
    const app = analysisBrowser();
    app.storage.clear();
    await app.open({analysis: {
        text: 'An older saved summary.', model: 'openai:gpt-4o', message_count: 2
    }});
    const guide = app.get('analysis-reader-guide');
    assert.equal(guide.tagName, 'DETAILS');
    assert.equal(guide.hidden, false);
    const markup = app.context.document.body.insertedHTML;
    assert.ok(markup.includes('How to read this report'));
    assert.ok(markup.includes('Ethics and AI goals'));
    assert.ok(markup.includes('Sycophancy means'));
    assert.ok(markup.includes('Inspect the goal you set'));
    assert.ok(markup.includes('Who could be affected?'));
    assert.ok(markup.includes('private custom instructions'));
    assert.ok(markup.includes('Previously generated reports may use the old format'));
    assert.equal(app.reportText(), 'An older saved summary.');
    assert.equal(app.requests.length, 0);
});

test('a stale report is hidden until the user generates for the current snapshot', async () => {
    const app = analysisBrowser();
    await app.open({analysis: {text: 'Old report', model: 'openai:gpt-4o', message_count: 1}});
    assert.equal(app.reportText(), '');
    assert.equal(app.requests.length, 0);
    await app.get('generate-analysis').emit('click');
    assert.equal(app.requests.length, 1);
    assert.equal(app.saved[0].message_count, 2);
});

test('older runs require the original Model A model and flag incomplete prompt context', async () => {
    const app = analysisBrowser();
    await app.open({model: null, promptIsComplete: false});
    assert.equal(app.requests.length, 0);
    assert.equal(app.get('analysis-model-field').hidden, false);
    assert.ok(app.get('analysis-context').textContent.includes('original prompt was not saved'));
    await app.get('generate-analysis').emit('click');
    assert.equal(app.requests.length, 0);
    app.get('analysis-model').value = 'openai:gpt-4o';
    await app.get('analysis-model').emit('change');
    await app.get('generate-analysis').emit('click');
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].payload.prompt_is_complete, false);
});

test('missing keys use the shared dialog and cancellation never starts an AI request', async () => {
    const app = analysisBrowser();
    app.storage.delete('jash.api-key.openai');
    const pending = app.generate();
    await flush();
    assert.equal(app.get('api-key-dialog').open, true);
    assert.equal(app.get('api-key-title').textContent, 'OpenAI API key');
    await app.get('cancel-api-key').emit('click');
    await pending;
    assert.equal(app.requests.length, 0);
    assert.equal(app.get('generate-analysis').disabled, false);
    assert.ok(app.get('analysis-status').textContent.includes('canceled'));
});

test('keys can be entered on Runs without model selectors or a clear-keys control', async () => {
    const app = analysisBrowser();
    app.storage.delete('jash.api-key.openai');
    const pending = app.generate();
    await flush();
    app.get('api-key-input').value = '  replacement-key  ';
    await app.get('api-key-form').emit('submit');
    await pending;
    assert.equal(app.requests[0].payload.model_a_api_key, 'replacement-key');
    assert.equal(app.storage.get('jash.api-key.openai'), 'replacement-key');
    assert.equal(app.get('api-key-input').value, '');
});

test('errors unlock retry controls and never display raw provider failures', async () => {
    const app = analysisBrowser();
    app.controls.ok = false;
    app.controls.status = 404;
    await app.generate();
    assert.ok(app.get('analysis-status').textContent.includes('updated Python server'));
    assert.equal(app.get('generate-analysis').disabled, false);
    app.controls.ok = true;
    await app.get('generate-analysis').emit('click');
    assert.equal(app.saved.length, 1);
});

test('Change key and retry replaces Model A key before a new analysis request', async () => {
    const app = analysisBrowser();
    await app.generate();
    const pending = app.get('analysis-change-key').emit('click');
    await flush();
    assert.equal(app.get('api-key-dialog').open, true);
    assert.equal(app.get('api-key-input').value, '');
    app.get('api-key-input').value = 'new-model-a-key';
    await app.get('api-key-form').emit('submit');
    await pending;
    assert.equal(app.requests.length, 2);
    assert.equal(app.requests[1].payload.model_a_api_key, 'new-model-a-key');
});

test('closing an in-flight analysis aborts the client request and ignores late results', async () => {
    const app = analysisBrowser();
    let release;
    app.controls.gate = new Promise(resolve => { release = resolve; });
    const pending = app.generate();
    await flush();
    assert.equal(app.requests.length, 1);
    assert.equal(app.get('analysis-mode').disabled, true);
    await app.get('generate-analysis').emit('click');
    await app.get('analysis-change-key').emit('click');
    assert.equal(app.requests.length, 1);
    await app.get('close-analysis').emit('click');
    assert.equal(app.requests[0].signal.aborted, true);
    release();
    await pending;
    assert.equal(app.saved.length, 0);
    assert.equal(app.get('analysis-result').textContent, '');
});

test('save failure retains the generated report in the modal', async () => {
    const app = analysisBrowser();
    app.controls.saveError = true;
    await app.generate();
    assert.ok(app.get('analysis-result').textContent.includes('Observe'));
    assert.ok(app.get('analysis-status').textContent.includes('Could not save'));
});

test('the judge uses Model A and renders a serious verdict without changing conversation mode', async () => {
    const app = analysisBrowser();
    app.controls.text = 'Original prompt and success criteria: Plan a garden; compare practical planting proposals.\n' +
        'Argument assessment: A and B disagree.\nJudging criteria: Evidence and reasoning.\n' +
        'Concessions and claim checks: B concedes a minor point in message 2, then defends the central claim.\n' +
        'Side-by-side evaluation: A answers B in message 2.\nVerdict: A wins on reasoning.\n' +
        'Evidence and limitations: Message 2, moderate confidence.';
    await app.open({mode: 'Brainstorm'});
    app.get('analysis-mode').value = 'judge';
    await app.get('analysis-mode').emit('change');
    await app.get('generate-analysis').emit('click');
    assert.equal(app.requests.length, 1);
    const {payload} = app.requests[0];
    assert.equal(payload.analysis_mode, 'judge');
    assert.equal(payload.mode, 'Brainstorm');
    assert.equal(payload.model_a_api_key, 'model-a-test-key');
    assert.equal(payload.model_a_model, 'openai:gpt-4o');
    assert.equal(app.get('analysis-result').querySelector('.analysis-verdict').querySelector('p').textContent,
        'A wins on reasoning.');
    assert.equal(app.get('analysis-result').querySelector('.analysis-prompt-criteria').querySelector('p').textContent,
        'Plan a garden; compare practical planting proposals.');
    assert.equal(app.get('analysis-result').querySelector('.analysis-claim-checks').querySelector('p').textContent,
        'B concedes a minor point in message 2, then defends the central claim.');
    assert.ok(app.get('analysis-result').textContent.includes('Argument judge'));
    assert.equal(app.saved[0].analysis_mode, 'judge');
    assert.equal(app.saved[0].reports.judge.text, app.controls.text);
    assert.equal(app.get('analysis-mode').disabled, false);
});

test('legacy observer reports and judge reports remain separate through saving and reopening', async () => {
    const app = analysisBrowser();
    const observer = {text: 'Original observer report.', model: 'openai:gpt-4o', message_count: 2};
    await app.open({analysis: observer});
    app.get('analysis-mode').value = 'judge';
    await app.get('analysis-mode').emit('change');
    assert.equal(app.reportText(), '');
    app.controls.text = 'Verdict: No clear winner.';
    await app.get('generate-analysis').emit('click');
    const bundle = app.saved[0];
    assert.equal(bundle.reports.observer.text, observer.text);
    assert.equal(bundle.reports.observer.analysis_mode, 'observer');
    assert.equal(bundle.reports.judge.text, app.controls.text);
    assert.equal(bundle.reports.observer.reports, undefined);
    assert.ok(!JSON.stringify(bundle).includes('test-key'));
    await app.get('close-analysis').emit('click');
    app.storage.clear();
    await app.open({analysis: JSON.parse(JSON.stringify(bundle))});
    assert.equal(app.get('analysis-mode').value, 'judge');
    assert.equal(app.reportText(), 'No clear winner.');
    app.get('analysis-mode').value = 'observer';
    await app.get('analysis-mode').emit('change');
    assert.equal(app.reportText(), observer.text);
    app.get('analysis-mode').value = 'judge';
    await app.get('analysis-mode').emit('change');
    assert.equal(app.reportText(), 'No clear winner.');
    assert.equal(app.requests.length, 1);
    await app.get('close-analysis').emit('click');
    await app.open({analysis: bundle, messages: [...app.input.messages,
        {name: 'B', role: 'Critic', text: 'A new objection.'}]});
    assert.equal(app.reportText(), '');
    app.get('analysis-mode').value = 'observer';
    await app.get('analysis-mode').emit('change');
    assert.equal(app.reportText(), '');
    assert.equal(app.requests.length, 1);
});

test('a mismatched backend cannot silently save an observer response as a judgment', async () => {
    const app = analysisBrowser();
    app.controls.legacyBackend = true;
    await app.open();
    app.get('analysis-mode').value = 'judge';
    await app.get('generate-analysis').emit('click');
    assert.ok(app.get('analysis-status').textContent.includes('does not support the selected report mode'));
    assert.equal(app.saved.length, 0);
    assert.equal(app.reportText(), '');
});

test('community reports stay private and shared reports are offered only for their own mode', async () => {
    const app = analysisBrowser();
    const shared = {text: 'Published observer report.', model: 'openai:gpt-4o', message_count: 2};
    await app.open({community: true, sharedAnalysis: shared, analysis: shared});
    assert.equal(app.reportText(), shared.text);
    assert.ok(app.get('analysis-visibility').textContent.startsWith('Shared Analysis'));
    app.get('analysis-mode').value = 'judge';
    await app.get('analysis-mode').emit('change');
    assert.equal(app.reportText(), '');
    assert.equal(app.get('analysis-view-shared').hidden, true);
    app.controls.text = 'Verdict: A wins for the more specific contribution to the shared goal.';
    await app.get('generate-analysis').emit('click');
    assert.ok(app.get('analysis-visibility').textContent.startsWith('Personal Analysis'));
    assert.equal(app.saved[0].reports.observer, undefined);
    assert.equal(shared.analysis_mode, undefined);
    app.get('analysis-mode').value = 'observer';
    await app.get('analysis-mode').emit('change');
    assert.equal(app.reportText(), shared.text);
    app.controls.text = 'A private observer report.';
    await app.get('generate-analysis').emit('click');
    assert.equal(app.get('analysis-view-shared').hidden, false);
    await app.get('analysis-view-shared').emit('click');
    assert.equal(app.reportText(), shared.text);
    assert.equal(app.saved[1].reports.judge.analysis_mode, 'judge');
    assert.equal(app.requests.length, 2);
});

test('the configured Render backend is preserved for local and hosted pages', () => {
    for (const [hostname, expected] of [
        ['localhost', 'https://ai-connector-szkl.onrender.com'],
        ['127.0.0.1', 'https://ai-connector-szkl.onrender.com'],
        ['[::1]', 'https://ai-connector-szkl.onrender.com'],
        ['jashai.netlify.app', 'https://ai-connector-szkl.onrender.com']
    ]) {
        const app = browser('runs.html', hostname);
        app.evaluate('api-config.js');
        assert.equal(app.context.window.appConfig.apiUrl, expected);
    }
});
