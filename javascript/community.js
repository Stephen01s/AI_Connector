import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';

import {
    collection,
    doc,
    getDoc,
    getDocs,
    limit,
    orderBy,
    query,
    serverTimestamp,
    setDoc,
    where
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

import { auth, db, usernameSessionKey } from './firebase.js';
import './account.js';

const communityList = document.querySelector('#community-list');
const communityDetail = document.querySelector('#community-detail');
const detailTitle = document.querySelector('#community-detail-title');
const detailAuthor = document.querySelector('#community-detail-author');
const detailDate = document.querySelector('#community-detail-date');
const communityMessages = document.querySelector('#community-messages');
const backButton = document.querySelector('#community-back');
const commentsSection = document.querySelector('#community-comments');
const commentList = document.querySelector('#community-comment-list');
const commentForm = document.querySelector('#community-comment-form');
const commentInput = document.querySelector('#community-comment-input');
const commentStatus = document.querySelector('#community-comment-status');
const analysisButton = document.querySelector('#analyze-community');
const analysisButtonLabel = analysisButton.querySelector('.analysis-trigger-label');

let requestVersion = 0;
let activeCommentPostId = null;

onAuthStateChanged(auth, updateCommentForm);

let detailRequestVersion = 0;
let selectedCommunityChat = null;
let selectedCommunityMessages = [];

const communityModelNames = new Map();
const communityAnalysisCache = new Map();


function setAnalysisButtonLabel(label) {
    analysisButtonLabel.textContent = label;
}

function clearCommunityAnalysis() {
    ++detailRequestVersion;

    selectedCommunityChat = null;
    selectedCommunityMessages = [];

    communityModelNames.clear();

    analysisButton.hidden = true;
    analysisButton.disabled = true;

    setAnalysisButtonLabel('Analyze conversation');
}

function selectCommunityAnalysis(chat, messages) {
    selectedCommunityChat = chat;

    selectedCommunityMessages = messages.map(data => ({
        name: data.agentId || 'Unknown participant',
        role: data.role || 'assistant',
        text: data.content || ''
    }));

    analysisButton.hidden = false;
    analysisButton.disabled = !selectedCommunityMessages.length;

    const hasAnalysis =
        chat.analysis?.message_count === selectedCommunityMessages.length &&
        typeof chat.analysis?.text === 'string' ||
        communityAnalysisCache.get(chat.id)?.message_count === selectedCommunityMessages.length;

    setAnalysisButtonLabel(
        hasAnalysis ? 'View Analysis' : 'Analyze conversation'
    );
}

analysisButton.addEventListener('click', async () => {
    if (
        !selectedCommunityChat ||
        !selectedCommunityMessages.length ||
        analysisButton.disabled
    ) {
        return;
    }

    const chat = selectedCommunityChat;
    const cacheKey = chat.id;

    await window.conversationAnalysis.open({
        prompt: chat.prompt || chat.title || 'Original prompt unavailable.',
        promptIsComplete: Boolean(chat.prompt),
        mode: chat.mode ?? null,
        model: chat.model_a_model || null,
        messages: selectedCommunityMessages,
        community: true,
        sharedAnalysis: chat.analysis?.message_count === selectedCommunityMessages.length ? chat.analysis : null,
        personalAnalysis: communityAnalysisCache.get(cacheKey),
        analysis: chat.analysis?.message_count === selectedCommunityMessages.length ? chat.analysis : communityAnalysisCache.get(cacheKey),

        onResult: report => {
            // Community is read-only.
            // Never write a viewer's report or API key
            // onto somebody else's published conversation.

            communityAnalysisCache.set(cacheKey, report);


            if (selectedCommunityChat === chat) {
                setAnalysisButtonLabel('View Analysis');
            }
        }
    });
});

document.querySelectorAll('[data-page]').forEach(button => {
    button.addEventListener('click', () => {
        window.location.href = button.dataset.page;
    });
});

function closeCommunityPopup() {
    clearCommunityAnalysis();

    history.replaceState(null, '', 'community.html');

    communityDetail.hidden = true;
    communityList.hidden = false;

    document.body.style.overflow = '';
}

backButton.addEventListener('click', closeCommunityPopup);

commentForm.addEventListener('submit', async event => {
    event.preventDefault();

    const comment = commentInput.value.trim();
    const user = auth.currentUser;
    const postId = activeCommentPostId;

    if (!comment) return;

    if (!user) {
        commentStatus.textContent = 'Sign in to post a comment.';
        return;
    }

    if (!postId) return;

    const commentRef = doc(collection(db, 'comments'));

    const submitButton = commentForm.querySelector(
        'button[type="submit"]'
    );

    submitButton.disabled = true;

    commentStatus.textContent = 'Posting comment…';

    try {
        const profileId = localStorage.getItem(usernameSessionKey);

        let username = user.displayName || 'Anonymous';

        if (profileId) {
            const profile = await getDoc(
                doc(db, 'users', profileId)
            );

            if (profile.exists() && profile.data().username) {
                username = profile.data().username;
            }
        }

        await setDoc(commentRef, {
            comment,
            postId,
            commentId: commentRef.id,
            userId: user.uid,
            username,
            createdAt: serverTimestamp()
        });

        commentInput.value = '';

        commentStatus.textContent = 'Comment posted.';

        await loadComments(postId);

    } catch (error) {
        console.error('Could not post comment:', error);

        commentStatus.textContent =
            error.code === 'permission-denied'
                ? 'You do not have permission to comment on this conversation.'
                : 'Could not post your comment. Please try again.';

    } finally {
        submitButton.disabled = !auth.currentUser;
    }
});

communityDetail.addEventListener('click', event => {
    if (event.target === communityDetail) {
        closeCommunityPopup();
    }
});

document.addEventListener('keydown', event => {
    const analysisOpen =
        document.querySelector('#analysis-dialog')?.open;

    const keyEntryOpen =
        document.querySelector('#api-key-dialog')?.open;

    if (
        event.key === 'Escape' &&
        !communityDetail.hidden &&
        !analysisOpen &&
        !keyEntryOpen
    ) {
        closeCommunityPopup();
    }
});

async function loadCommunity() {
    const version = ++requestVersion;

    clearCommunityAnalysis();

    const chatId = new URLSearchParams(
        window.location.search
    ).get('chat');

    communityDetail.hidden = true;
    communityList.hidden = false;

    document.body.style.overflow = '';

    communityList.replaceChildren();

    const loading = document.createElement('p');

    loading.textContent = 'Loading conversations...';

    communityList.append(loading);

    try {
        const snapshot = await getDocs(
            query(
                collection(db, 'chats'),
                where('isPublic', '==', true)
            )
        );

        if (version !== requestVersion) {
            return;
        }

        communityList.replaceChildren();

        const chats = snapshot.docs
            .map(item => ({
                ...item.data(),
                id: item.id
            }))
            .sort((a, b) =>
                timestampMillis(b.updatedAt || b.createdAt) -
                timestampMillis(a.updatedAt || a.createdAt)
            );

        chats.forEach(createCommunityCard);

        if (!chats.length) {
            showMessage('No conversations have been shared yet.');
        }

    } catch (error) {
        if (version !== requestVersion) {
            return;
        }

        console.error(
            'Could not load Community conversations:',
            error
        );

        communityList.replaceChildren();

        if (error.code === 'permission-denied') {
            showMessage(
                'Unable to load Community conversations because Firebase permissions were denied.'
            );
        } else {
            showMessage(
                'Could not load conversations. Please try again.'
            );
        }
    }

    if (chatId && version === requestVersion) {
        await showPublicChat(chatId);
    }
}

function createCommunityCard(chat) {
    const card = document.createElement('article');

    card.className = 'community-card';

    const title = document.createElement('h2');

    title.textContent = chat.title || 'Untitled Conversation';

    const author = document.createElement('p');

    author.className = 'community-byline';

    author.textContent =
        `Shared by ${chat.username || 'Anonymous'}`;

    const preview = document.createElement('p');

    preview.className = 'community-preview';

    const firstMessage =
        chat.preview || chat.messages?.[0]?.content;

    if (
        typeof firstMessage === 'string' &&
        firstMessage.trim()
    ) {
        preview.textContent = formatPreview(firstMessage);

    } else {
        preview.textContent = 'Loading preview...';

        loadMessagePreview(
            chat.id,
            preview,
            requestVersion
        );

    }

    const footer = document.createElement('div');

    footer.className = 'community-card-footer';

    const date = document.createElement('span');

    date.textContent = formatTimestamp(
        chat.updatedAt || chat.createdAt
    );

    const viewButton = document.createElement('button');

    viewButton.type = 'button';
    viewButton.className = 'light';
    viewButton.textContent = 'View Conversation';

    viewButton.addEventListener('click', () => {
        history.pushState(
            null,
            '',
            `community.html?chat=${encodeURIComponent(chat.id)}`
        );

        return showPublicChat(chat.id);
    });

    footer.append(date, viewButton);

    card.append(title, author, preview, footer);

    communityList.append(card);
}

function formatPreview(content) {
    const text = content.replace(/\s+/g, ' ').trim();

    const maxLength = 200;

    return text.length > maxLength
        ? text.slice(0, maxLength).trimEnd() + '...'
        : text;
}

async function loadMessagePreview(
    chatId,
    previewElement,
    version
) {
    try {
        const messagesRef = collection(
            db,
            'chats',
            chatId,
            'messages'
        );

        const snapshot = await getDocs(
            query(
                messagesRef,
                orderBy('timestamp', 'asc'),
                limit(1)
            )
        );

        if (
            version !== requestVersion ||
            !previewElement.isConnected
        ) {
            return;
        }

        if (snapshot.empty) {
            previewElement.textContent = 'No messages available.';
            return;
        }

        const firstMessage = snapshot.docs[0].data().content;

        previewElement.textContent =
            typeof firstMessage === 'string' &&
            firstMessage.trim()
                ? formatPreview(firstMessage)
                : 'No conversation preview available.';

    } catch (error) {
        console.error('Could not load message preview:', error);

        if (
            version === requestVersion &&
            previewElement.isConnected
        ) {
            previewElement.textContent = 'Preview unavailable.';
        }
    }
}

async function showPublicChat(chatId) {
    clearCommunityAnalysis();

    const detailVersion = detailRequestVersion;
    const version = requestVersion;

    const isCurrent = () =>
        version === requestVersion &&
        detailVersion === detailRequestVersion &&
        !communityDetail.hidden;

    communityList.hidden = false;
    communityDetail.hidden = false;

    document.body.style.overflow = 'hidden';

    detailTitle.textContent = 'Loading conversation…';

    detailAuthor.textContent = '';
    detailDate.textContent = '';

    communityMessages.replaceChildren();

    activeCommentPostId = null;

    commentsSection.hidden = true;

    commentList.replaceChildren();

    commentStatus.textContent = '';

    try {
        const chatRef = doc(db, 'chats', chatId);

        const chatSnapshot = await getDoc(chatRef);

        if (!isCurrent()) {
            return;
        }

        if (
            !chatSnapshot.exists() ||
            chatSnapshot.data().isPublic !== true
        ) {
            throw new Error(
                'This conversation is private or unavailable.'
            );
        }

        const chat = {
            ...chatSnapshot.data(),
            id: chatId
        };

        activeCommentPostId = chatId;

        commentsSection.hidden = false;

        updateCommentForm();

        // Display the original initial prompt.
        detailTitle.textContent =
            chat.prompt ||
            chat.title ||
            'Initial prompt unavailable.';

        detailAuthor.textContent =
            `Shared by ${chat.username || 'Anonymous'}`;

        detailDate.textContent = formatTimestamp(
            chat.createdAt || chat.updatedAt
        );

        const messages = await getDocs(
            query(
                collection(db, 'chats', chatId, 'messages'),
                orderBy('timestamp', 'asc')
            )
        );

        if (!isCurrent()) {
            return;
        }

        const transcript = [];

        if (messages.empty) {
            showDetailMessage('No messages available.');

        } else {
            messages.forEach(message => {
                const data = message.data();

                transcript.push(data);

                createMessageRow(data);
            });
        }

        selectCommunityAnalysis(chat, transcript);

        await loadComments(chatId);

    } catch (error) {
        if (!isCurrent()) {
            return;
        }

        console.error('Could not load conversation:', error);

        detailTitle.textContent = 'Conversation unavailable';

        showDetailMessage(
            error.message ===
                'This conversation is private or unavailable.' ||
            error.code === 'permission-denied'
                ? 'This conversation is private or unavailable.'
                : 'Could not load this conversation.'
        );
    }
}

function updateCommentForm() {
    const signedIn = Boolean(auth.currentUser);

    commentInput.disabled = !signedIn;

    commentForm.querySelector(
        'button[type="submit"]'
    ).disabled = !signedIn;

    commentInput.placeholder = signedIn
        ? 'Write a comment…'
        : 'Sign in to join the conversation';
}

async function loadComments(postId) {
    commentList.replaceChildren();

    try {
        const snapshot = await getDocs(
            query(
                collection(db, 'comments'),
                where('postId', '==', postId)
            )
        );

        if (activeCommentPostId !== postId) return;

        if (snapshot.empty) {
            const empty = document.createElement('p');

            empty.textContent = 'No comments yet.';

            commentList.append(empty);

            return;
        }

        snapshot.docs
            .sort((a, b) =>
                timestampMillis(a.data().createdAt) -
                timestampMillis(b.data().createdAt)
            )
            .forEach(item => {
                const data = item.data();

                const card = document.createElement('article');

                card.className = 'community-comment';

                const author = document.createElement('strong');

                author.textContent =
                    data.username || 'Anonymous';

                const body = document.createElement('p');

                body.textContent = data.comment || '';

                const time = document.createElement('time');

                time.textContent = formatTimestamp(data.createdAt);

                card.append(author, body, time);

                commentList.append(card);
            });

    } catch (error) {
        console.error('Could not load comments:', error);

        if (activeCommentPostId === postId) {
            const message = document.createElement('p');

            message.textContent =
                'Comments could not be loaded.';

            commentList.append(message);
        }
    }
}

function createMessageRow(data) {
    const row = document.createElement('article');

    row.className = 'run-message';
    // Model A blue, Model B purple, humans green.

    const sender = String(data.agentId || '').trim();

    const role = String(data.role || '').trim();

    const isHuman =
        /^(human|user|moderator)$/i.test(sender) ||
        /^(human|user|moderator)$/i.test(role);

    if (isHuman) {
        row.classList.add('message-human');

    } else {
        const modelKey = sender || role || 'assistant';

        if (!communityModelNames.has(modelKey)) {
            communityModelNames.set(
                modelKey,
                communityModelNames.size
            );
        }

        if (communityModelNames.get(modelKey) % 2 === 1) {
            row.classList.add('message-model-b');
        }
    }

    const byline = document.createElement('div');

    byline.className = 'run-message-byline';

    byline.textContent =
        `${data.agentId ? `${data.agentId} · ` : ''}${data.role || 'message'}`;

    const content = document.createElement('p');

    content.textContent = data.content || '';

    const time = document.createElement('time');

    time.textContent = formatTimestamp(data.timestamp);

    row.append(byline, content, time);

    communityMessages.append(row);
}

function showMessage(message) {
    const paragraph = document.createElement('p');

    paragraph.className = 'community-notice';

    paragraph.textContent = message;

    communityList.append(paragraph);
}

function showDetailMessage(message) {
    const paragraph = document.createElement('p');

    paragraph.textContent = message;

    communityMessages.append(paragraph);
}

function timestampMillis(value) {
    if (value?.toDate) {
        return value.toDate().getTime();
    }

    if (value instanceof Date) {
        return value.getTime();
    }

    return 0;
}

function formatTimestamp(timestamp) {
    let date;

    if (timestamp?.toDate) {
        date = timestamp.toDate();

    } else if (timestamp instanceof Date) {
        date = timestamp;

    } else {
        return 'Date unavailable';
    }

    if (Number.isNaN(date.getTime())) {
        return 'Date unavailable';
    }

    return date.toLocaleDateString('en-US', {
        month: 'numeric',
        day: 'numeric',
        year: 'numeric'
    });
}


window.addEventListener('popstate', () => {
    document.body.style.overflow = '';

    loadCommunity();
});


loadCommunity();
