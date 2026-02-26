// TOMMY VOICE ASSISTANT - ROBUST RECORD & UPLOAD VERSION

const displayArea = document.getElementById('display-area');
const micBtn = document.getElementById('mic-btn');
const visualizer = document.getElementById('visualizer');
const statusBadge = document.getElementById('status-text');
const loadingOverlay = document.getElementById('loading');
const errorToast = document.getElementById('error-toast');
const errorMessage = document.getElementById('error-message');

let isRecording = false;
let mediaRecorder = null;
let audioChunks = [];
let currentTranscriptElement = null;

// Speech Synthesis Setup
const synth = window.speechSynthesis;

// 1. Setup MediaRecorder for Audio Upload
async function initRecorder() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);

        mediaRecorder.ondataavailable = (event) => {
            audioChunks.push(event.data);
        };

        mediaRecorder.onstop = async () => {
            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            audioChunks = [];
            processAudio(audioBlob);
        };

        console.log("Audio recorder initialized.");
    } catch (err) {
        showError("Microphone access denied or not available.");
        console.error("Error initializing recorder:", err);
    }
}

// 2. Main Button Toggle
micBtn.addEventListener('click', async () => {
    // Unblock speech synthesis on first click
    if (!window.speechSynthesis.speaking) {
        const startup = new SpeechSynthesisUtterance("");
        window.speechSynthesis.speak(startup);
    }

    if (!mediaRecorder) await initRecorder();

    if (!isRecording) {
        startRecording();
    } else {
        stopRecording();
    }
});

function startRecording() {
    isRecording = true;
    audioChunks = [];
    mediaRecorder.start();

    micBtn.classList.add('mic-active');
    visualizer.classList.add('listening');
    statusBadge.textContent = "Recording...";
    addMessage('user', "Listening to your request...", true);
}

function stopRecording() {
    isRecording = false;
    mediaRecorder.stop();

    micBtn.classList.remove('mic-active');
    visualizer.classList.remove('listening');
    statusBadge.textContent = "Processing...";
}

// 3. Send Audio to Backend
async function processAudio(blob) {
    loadingOverlay.classList.remove('hidden');

    const formData = new FormData();
    formData.append('audio', blob, 'command.webm');

    try {
        const response = await fetch('/ask', {
            method: 'POST',
            body: formData
        });

        const data = await response.json();

        if (data.response) {
            // Remove the "Listening..." message
            if (currentTranscriptElement) {
                currentTranscriptElement.remove();
                currentTranscriptElement = null;
            }

            addMessage('user', "Done (Voice Command)");
            addMessage('ai', data.response);
            speak(data.response);
        } else {
            showError(data.error || "Unknown response error");
        }
    } catch (err) {
        showError("Server communication error. Make sure app.py is running.");
        console.error(err);
    } finally {
        loadingOverlay.classList.add('hidden');
        statusBadge.textContent = "Idle";
    }
}

// UI HELPERS
function addMessage(role, text, isInterim = false) {
    if (isInterim) {
        if (!currentTranscriptElement) {
            currentTranscriptElement = createMessageElement('user', text);
            displayArea.appendChild(currentTranscriptElement);
        }
        currentTranscriptElement.querySelector('p').textContent = text;
        scrollToBottom();
        return;
    }

    const msgElement = createMessageElement(role, text);
    displayArea.appendChild(msgElement);

    const welcome = document.querySelector('.welcome-message');
    if (welcome) welcome.remove();

    scrollToBottom();
}

function createMessageElement(role, text) {
    const div = document.createElement('div');
    div.className = `text-card ${role}-card`;
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = role === 'user' ? 'YOU' : 'PONDY';
    const p = document.createElement('p');
    p.textContent = text;
    div.appendChild(label);
    div.appendChild(p);
    return div;
}

function scrollToBottom() {
    displayArea.scrollTop = displayArea.scrollHeight;
}

function speak(text) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    let selectedVoice = voices.find(v => v.name.includes('Google UK English Male')) ||
        voices.find(v => v.lang.startsWith('en'));
    if (selectedVoice) utterance.voice = selectedVoice;
    utterance.pitch = 1.0;
    utterance.rate = 1.0;
    window.speechSynthesis.speak(utterance);
}

function showError(msg) {
    errorMessage.textContent = msg;
    errorToast.classList.remove('hidden');
    setTimeout(() => errorToast.classList.add('hidden'), 5000);
}

// Direct Test
window.testTommyVoice = () => speak("Hello! I am Voice of Pondy. Audio system is ready.");
window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
