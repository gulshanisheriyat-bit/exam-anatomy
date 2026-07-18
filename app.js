// =============================================
// ANATOMIYA IMTIHON — Main Application Logic
// =============================================

// ===== HAQIQIY MA'LUMOTLAR BAZASI =====
const DEFAULT_DATA = [
  {
    ticket: 1,
    questions: [
      {
        id: "1-1",
        title: "Bo'yin umurtqalari tuzilishi va o'ziga xosligi",
        videos: [{ videoId: "gqlPLfxntC4", channel: "Ad Astra", start: 0, end: 0 }]
      },
      {
        id: "1-2",
        title: "So'lak bezlari",
        videos: [{ videoId: "mWLo4y34f_A", channel: "Medical Planet", start: 0, end: 0 }]
      }
    ]
  }
];

// ===== STATE =====
let appData = [];
let isAdmin = false;
let currentQuestion = null;
let currentVideoIndex = 0;
let ytPlayer = null;
let ytReady = false;
let endTimeInterval = null;

// ===== INIT =====
async function init() {
  initTheme();
  await loadData();
  renderTickets();
  updateStats();
}

// ===== DATA MANAGEMENT (data.json) =====
async function loadData() {
  try {
    const response = await fetch(`data.json?v=${Date.now()}`);
    if (!response.ok) throw new Error("Faylni yuklab bo'lmadi");
    appData = await response.json();
    
    // Eski formatni yangisiga o'tkazish (agar mavjud bo'lsa)
    appData.forEach(t => t.questions.forEach(q => {
      if (!q.videos) {
        q.videos = [{ videoId: q.videoId, channel: q.channel, start: q.start, end: q.end }];
      }
    }));
    console.log("📥 data.json muvaffaqiyatli yuklandi");
  } catch (error) {
    console.warn("data.json yuklab bo'lmadi, standart ma'lumotlar yuklanmoqda...", error);
    appData = JSON.parse(JSON.stringify(DEFAULT_DATA));
  }
}

async function saveData() {
  try {
    const response = await fetch('/api/save', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(appData, null, 2)
    });
    
    if (response.ok) {
      const res = await response.json();
      if (res.success) {
        showToast("Ma'lumotlar serverdagi data.json fayliga saqlandi ✓", "success");
        return;
      }
    }
  } catch (e) {
    console.warn("Backend topilmadi yoki xatolik yuz berdi. Yuklab olish rejimi ishga tushadi.", e);
  }
  
  // Download data.json fallback
  triggerJsonDownload();
}

function triggerJsonDownload() {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'data.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast("data.json yuklab olindi! Uni loyiha papkasiga joylashtiring.", "success");
}

async function resetData() {
  if (confirm("Barcha o'zgarishlar o'chiriladi va data.json standart holatga qaytadi. Davom etasizmi?")) {
    appData = JSON.parse(JSON.stringify(DEFAULT_DATA));
    await saveData();
    renderTickets();
    updateStats();
    showWelcome();
    showToast("Ma'lumotlar tiklandi", "success");
  }
}

// ===== RENDER SIDEBAR =====
function renderTickets(filter = '') {
  const container = document.getElementById('ticketList');
  container.innerHTML = '';
  const filterLower = filter.toLowerCase();
  
  // Get learnt questions list
  let learntList = [];
  try {
    learntList = JSON.parse(localStorage.getItem('anatomyLearntQuestions')) || [];
  } catch (e) {
    learntList = [];
  }

  appData.forEach((ticket) => {
    // Kamida bitta savolida video havola bo'lmagan bilet
    const isIncomplete = ticket.questions.some(q => !q.videos || q.videos.length === 0 || !q.videos[0].videoId);

    const filteredQuestions = ticket.questions.filter(q => {
      const channelMatch = q.videos && q.videos.some(v => v.channel && v.channel.toLowerCase().includes(filterLower));
      return q.title.toLowerCase().includes(filterLower) ||
             channelMatch ||
             `${ticket.ticket}`.includes(filterLower);
    });

    if (filter && filteredQuestions.length === 0) return;

    const group = document.createElement('div');
    group.className = 'ticket-group';

    const isActive = currentQuestion && ticket.questions.some(q => q.id === currentQuestion.id);
    const isExpanded = isActive || !!filter;
    const displayQuestions = filter ? filteredQuestions : ticket.questions;

    group.innerHTML = `
      <div class="ticket-group-header ${isExpanded ? 'active' : ''} ${isIncomplete ? 'incomplete-ticket' : ''}" 
           onclick="toggleTicket(this)">
        <div class="ticket-title">
          <span class="ticket-num">${ticket.ticket}</span>
          Bilet ${ticket.ticket} ${isIncomplete ? '<span class="incomplete-badge" title="Kamida bitta savolda video yo\'q">⚠️</span>' : ''}
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="q-count">${ticket.questions.length} savol</span>
          <span class="chevron">▼</span>
        </div>
      </div>
      <div class="question-list ${isExpanded ? 'expanded' : ''}">
        ${displayQuestions.map((q, i) => {
          const firstChannel = q.videos && q.videos[0] && q.videos[0].channel;
          const hasVideo = q.videos && q.videos.length > 0 && q.videos[0].videoId;
          const isLearnt = learntList.includes(q.id);
          return `
            <div class="question-item ${currentQuestion && currentQuestion.id === q.id ? 'active' : ''} ${isLearnt ? 'learnt-item' : ''}" 
                 onclick="selectQuestion('${q.id}')" id="q-${q.id}">
              <span class="q-num">${i + 1}</span>
              <div style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;">
                <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;">${q.title}</div>
                ${!hasVideo ? '<span class="no-video-dot" title="Video mavjud emas"></span>' : ''}
                ${firstChannel ? `<div style="font-size:0.68rem;color:var(--text-muted);margin-top:2px;">📺 ${firstChannel}</div>` : ''}
              </div>
              ${isLearnt ? '<span class="learnt-checkmark">✓</span>' : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;

    container.appendChild(group);
  });
}

function toggleTicket(header) {
  const wasActive = header.classList.contains('active');
  document.querySelectorAll('.ticket-group-header').forEach(h => h.classList.remove('active'));
  document.querySelectorAll('.question-list').forEach(l => l.classList.remove('expanded'));
  if (!wasActive) {
    header.classList.add('active');
    header.nextElementSibling.classList.add('expanded');
  }
}

function filterQuestions(value) {
  renderTickets(value);
}

function updateStats() {
  const totalTickets = appData.length;
  const totalQuestions = appData.reduce((sum, t) => sum + t.questions.length, 0);
  document.getElementById('statsText').textContent = `${totalTickets} bilet · ${totalQuestions} savol`;
}

// ===== QUESTION SELECTION =====
function selectQuestion(qId) {
  let question = null;
  let ticketNum = null;

  for (const t of appData) {
    const found = t.questions.find(q => q.id === qId);
    if (found) {
      question = found;
      ticketNum = t.ticket;
      break;
    }
  }
  if (!question) return;

  currentQuestion = question;
  currentVideoIndex = 0;

  // UI ko'rsatish
  document.getElementById('welcomeScreen').style.display = 'none';
  document.getElementById('playerSection').style.display = 'block';

  // Breadcrumb va sarlavha
  document.getElementById('breadTicket').textContent = `Bilet ${ticketNum}`;
  document.getElementById('breadQuestion').textContent = question.title;
  const hasVideo = question.videos && question.videos.length > 0 && question.videos[0].videoId;
  document.getElementById('questionTitle').innerHTML = `${question.title}${!hasVideo ? ' <span class="no-video-dot inline-dot" title="Video mavjud emas"></span>' : ''}`;

  // Aktiv savolni belgilash
  document.querySelectorAll('.question-item').forEach(el => el.classList.remove('active'));
  const activeEl = document.getElementById(`q-${qId}`);
  if (activeEl) activeEl.classList.add('active');

  // Multi-video tugmalarini chizish
  renderSourceTabs(question);

  // Update learnt status toggle button
  updateLearntButtonState();

  // Load and display personal note
  loadQuestionNote();

  // Mobildan sidebarnni yopish
  document.getElementById('sidebar').classList.remove('open');
  
  applyVideoSource();
}

function selectVideoSource(index) {
  if (!currentQuestion || !currentQuestion.videos || !currentQuestion.videos[index]) return;
  currentVideoIndex = index;
  
  renderSourceTabs(currentQuestion);
  applyVideoSource();
}

function renderSourceTabs(question) {
  const tabsContainer = document.getElementById('sourceTabs');
  if (!tabsContainer) return;
  tabsContainer.innerHTML = '';
  if (!question || !question.videos || question.videos.length === 0) return;
  question.videos.forEach((v, idx) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'source-tab-item';

    const btn = document.createElement('button');
    btn.className = `source-btn${idx === currentVideoIndex ? ' active' : ''}`;
    btn.textContent = `${idx + 1}-manba${v.channel ? ` (${v.channel})` : ''}`;
    btn.onclick = () => selectVideoSource(idx);
    wrapper.appendChild(btn);

    if (isAdmin) {
      const delBtn = document.createElement('button');
      delBtn.className = 'source-del-btn';
      delBtn.textContent = '×';
      delBtn.title = `${idx + 1}-manbani o'chirish`;
      delBtn.onclick = (e) => deleteVideoSource(idx, e);
      wrapper.appendChild(delBtn);
    }

    tabsContainer.appendChild(wrapper);
  });
}

function deleteVideoSource(index, event) {
  event.stopPropagation();
  if (!currentQuestion || !currentQuestion.videos) return;
  if (!confirm(`${index + 1}-manbani o'chirishni tasdiqlaysizmi?`)) return;

  currentQuestion.videos.splice(index, 1);

  // Also update in appData
  for (const t of appData) {
    const q = t.questions.find(q => q.id === currentQuestion.id);
    if (q) { q.videos = currentQuestion.videos; break; }
  }

  saveData();

  if (currentVideoIndex >= currentQuestion.videos.length) {
    currentVideoIndex = Math.max(0, currentQuestion.videos.length - 1);
  }

  renderSourceTabs(currentQuestion);
  applyVideoSource();
  showToast("Manba o'chirildi", "success");
}

function applyVideoSource() {
  if (!currentQuestion) return;
  const v = (currentQuestion.videos && currentQuestion.videos.length > 0) 
            ? currentQuestion.videos[currentVideoIndex] 
            : null;

  const placeholder = document.getElementById('videoPlaceholder');
  const ytPlayerEl = document.getElementById('ytPlayer');

  if (!v || !v.videoId) {
    document.getElementById('startTime').value = '';
    document.getElementById('endTime').value = '';
    
    if (isAdmin) {
      document.getElementById('adminVideoUrl').value = '';
      document.getElementById('adminStart').value = '';
      document.getElementById('adminEnd').value = '';
      document.getElementById('adminTitle').value = currentQuestion.title;
    }
    
    if (ytPlayer && typeof ytPlayer.stopVideo === 'function') {
      try { ytPlayer.stopVideo(); } catch(e) {}
    }
    
    if (ytPlayerEl) {
      ytPlayerEl.style.display = 'none';
    }
    
    if (placeholder) {
      placeholder.style.display = 'flex';
      placeholder.innerHTML = `
        <div class="play-icon" style="border-color: var(--text-secondary); color: var(--text-secondary); cursor: default;">📺</div>
        <span style="font-weight: 500; color: var(--text-secondary);">Hozircha manba mavjud emas</span>
      `;
    }
    return;
  }

  if (ytPlayerEl) {
    ytPlayerEl.style.display = 'block';
  }
  if (placeholder) {
    placeholder.innerHTML = `
      <div class="play-icon">▶</div>
      <span>Video yuklanmoqda...</span>
    `;
  }

  document.getElementById('startTime').value = secondsToMmss(v.start);
  document.getElementById('endTime').value = secondsToMmss(v.end);
  
  if (isAdmin) {
    document.getElementById('adminVideoUrl').value = `https://youtube.com/watch?v=${v.videoId}`;
    document.getElementById('adminStart').value = secondsToMmss(v.start);
    document.getElementById('adminEnd').value = secondsToMmss(v.end);
    document.getElementById('adminTitle').value = currentQuestion.title;
  }
  
  loadVideo(v.videoId, v.start, v.end);
}

function showWelcome() {
  currentQuestion = null;
  document.getElementById('welcomeScreen').style.display = 'flex';
  document.getElementById('playerSection').style.display = 'none';
  document.querySelectorAll('.question-item').forEach(el => el.classList.remove('active'));
}

// ===== YOUTUBE IFRAME API =====
// Bu funksiya YouTube IFrame API to'liq yuklanganda avtomatik chaqiriladi
function onYouTubeIframeAPIReady() {
  ytReady = true;
  console.log('✅ YouTube IFrame API tayyor');
}

function loadVideo(videoId, start, end) {
  const placeholder = document.getElementById('videoPlaceholder');

  // Oldingi end-time watcherni tozalash
  if (endTimeInterval) {
    clearInterval(endTimeInterval);
    endTimeInterval = null;
  }

  const startSec = parseInt(start) || 0;
  const endSec = parseInt(end) || 0;

  if (ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
    // Player mavjud — yangi video yuklash
    const loadParams = { videoId: videoId, startSeconds: startSec };
    if (endSec > 0) loadParams.endSeconds = endSec;
    ytPlayer.loadVideoById(loadParams);
    if (placeholder) placeholder.style.display = 'none';
  } else if (ytReady) {
    // Yangi player yaratish
    // Eski div yoki iframe ni tozalab, yangi toza div yaratish
    let container = document.getElementById('ytPlayer');
    if (container) {
      if (container.tagName.toUpperCase() === 'IFRAME') {
        const newDiv = document.createElement('div');
        newDiv.id = 'ytPlayer';
        container.parentNode.replaceChild(newDiv, container);
      } else {
        container.innerHTML = '';
      }
    }

    ytPlayer = new YT.Player('ytPlayer', {
      height: '100%',
      width: '100%',
      videoId: videoId,
      playerVars: {
        autoplay: 1,
        cc_load_policy: 1,     // Subtitrlarni ko'rsatish
        cc_lang_pref: 'ru',    // Subtitrl tili
        hl: 'uz',              // Interfeys tili
        modestbranding: 1,     // YouTube logosini kamaytirish
        rel: 0,                // Tegishli videolarni o'chirish
        fs: 1,                 // Fullscreen ruxsat
        start: startSec,
        end: endSec > 0 ? endSec : undefined
      },
      events: {
        onReady: function(event) {
          if (placeholder) placeholder.style.display = 'none';
          event.target.playVideo();
          console.log('▶ Video tayyor:', videoId);
        },
        onStateChange: onPlayerStateChange,
        onError: function(event) {
          console.error('❌ YouTube xatolik:', event.data);
          showToast("Video yuklanmadi. Havolani tekshiring.", "error");
        }
      }
    });
  } else {
    // API hali tayyor emas — qayta urinish
    console.log('⏳ YouTube API kutilmoqda...');
    setTimeout(() => loadVideo(videoId, start, end), 500);
    return;
  }

  // End time watcherni o'rnatish (playerVars.end ishlamasa backup sifatida)
  if (endSec > 0) {
    endTimeInterval = setInterval(() => {
      if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        const current = ytPlayer.getCurrentTime();
        if (current >= endSec) {
          ytPlayer.pauseVideo();
          ytPlayer.seekTo(startSec, true);
          clearInterval(endTimeInterval);
          endTimeInterval = null;
          showToast("Video belgilangan vaqtda to'xtadi", "success");
        }
      }
    }, 500);
  }
}

function onPlayerStateChange(event) {
  // YT.PlayerState.ENDED = 0
  if (event.data === 0) {
    console.log('⏹ Video tugadi');
  }
}


// ===== VAQTLARNI SAQLASH (foydalanuvchi uchun) =====
function saveTimeSettings() {
  if (!currentQuestion || !currentQuestion.videos) {
    showToast("Avval savolni tanlang", "error");
    return;
  }

  const startVal = mmssToSeconds(document.getElementById('startTime').value);
  const endVal = mmssToSeconds(document.getElementById('endTime').value);

  if (endVal > 0 && endVal <= startVal) {
    showToast("Tugash vaqti boshlanish vaqtidan katta bo'lishi kerak!", "error");
    return;
  }

  const v = currentQuestion.videos[currentVideoIndex];
  if (v) {
    v.start = startVal;
    v.end = endVal;
    saveData();

    showToast(`Vaqt saqlandi: ${formatTime(startVal)} → ${endVal > 0 ? formatTime(endVal) : 'oxirigacha'}`, "success");
    loadVideo(v.videoId, startVal, endVal);
  }
}

// ===== TIME HELPERS =====
function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// Convert "MM:SS" or "M:SS" string to total seconds (integer)
function mmssToSeconds(val) {
  if (!val || val === '') return 0;
  const str = String(val).trim();
  if (str.includes(':')) {
    const parts = str.split(':');
    const mins = parseInt(parts[0]) || 0;
    const secs = parseInt(parts[1]) || 0;
    return mins * 60 + secs;
  }
  return parseInt(str) || 0;
}

// Convert total seconds to "M:SS" display string (empty if 0)
function secondsToMmss(secs) {
  if (!secs || secs <= 0) return '';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function extractVideoId(url) {
  if (!url) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/
  ];
  for (const p of patterns) {
    const match = url.match(p);
    if (match) return match[1];
  }
  return null;
}

// ===== ADMIN REJIMI =====
function toggleAdmin() {
  isAdmin = !isAdmin;
  const badge = document.getElementById('adminBadge');
  const panel = document.getElementById('adminPanel');
  const timeControls = document.getElementById('userTimeControls');
  const btn = document.getElementById('adminToggleBtn') || document.getElementById('innerAdminBtn');

  if (badge) badge.style.display = isAdmin ? 'inline-block' : 'none';
  if (panel) panel.style.display = isAdmin ? 'block' : 'none';
  if (timeControls) timeControls.style.display = isAdmin ? 'block' : 'none';
  if (btn) btn.innerHTML = isAdmin ? '🔓 Chiqish' : '🔐 Admin';

  if (isAdmin) {
    document.body.classList.add('admin-mode');
    if (btn) btn.classList.add('btn-accent');
    showToast("Admin rejim yoqildi", "success");

    // "Qo'shish" tugmasini qo'shish
    if (!document.getElementById('addQuestionBtn')) {
      const addBtn = document.createElement('button');
      addBtn.id = 'addQuestionBtn';
      addBtn.className = 'btn btn-accent';
      addBtn.innerHTML = "➕ Yangi Savol Qo'shish";
      addBtn.onclick = openAddModal;
      document.querySelector('.header-actions').insertBefore(addBtn, btn);
    }

    // Admin maydonlarini to'ldirish
    if (currentQuestion && currentQuestion.videos && currentQuestion.videos[currentVideoIndex]) {
      const v = currentQuestion.videos[currentVideoIndex];
      document.getElementById('adminVideoUrl').value = `https://youtube.com/watch?v=${v.videoId}`;
      document.getElementById('adminStart').value = secondsToMmss(v.start);
      document.getElementById('adminEnd').value = secondsToMmss(v.end);
      document.getElementById('adminTitle').value = currentQuestion.title;
    }
  } else {
    document.body.classList.remove('admin-mode');
    btn.classList.remove('btn-accent');
    showToast("Admin rejim o'chirildi", "success");
    const addBtn = document.getElementById('addQuestionBtn');
    if (addBtn) addBtn.remove();
  }

  if (currentQuestion) renderSourceTabs(currentQuestion);
}

function saveVideoChanges() {
  if (!currentQuestion) {
    showToast("Avval savolni tanlang", "error");
    return;
  }

  const urlInput = document.getElementById('adminVideoUrl').value;
  const newVideoId = extractVideoId(urlInput);
  const newStart = mmssToSeconds(document.getElementById('adminStart').value);
  const newEnd = mmssToSeconds(document.getElementById('adminEnd').value);
  const newTitle = document.getElementById('adminTitle').value.trim();

  if (!newVideoId && urlInput.trim() !== '') {
    showToast("Noto'g'ri YouTube havola!", "error");
    return;
  }
  if (!newTitle) {
    showToast("Savol matni bo'sh bo'lmasligi kerak!", "error");
    return;
  }

  // If there are no videos, initialize the array
  if (!currentQuestion.videos) currentQuestion.videos = [];
  if (currentQuestion.videos.length === 0) {
    currentVideoIndex = 0;
    currentQuestion.videos.push({ videoId: '', channel: '', start: 0, end: 0 });
  }

  const oldVideoId = currentQuestion.videos[currentVideoIndex]?.videoId || '';
  const channelToClear = (newVideoId !== oldVideoId) ? '' : (currentQuestion.videos[currentVideoIndex]?.channel || '');

  for (const t of appData) {
    const q = t.questions.find(q => q.id === currentQuestion.id);
    if (q) {
      if (!q.videos) q.videos = [];
      if (q.videos.length === 0) {
        q.videos.push({ videoId: '', channel: '', start: 0, end: 0 });
      }
      q.videos[currentVideoIndex].videoId = newVideoId || '';
      q.videos[currentVideoIndex].start = newStart;
      q.videos[currentVideoIndex].end = newEnd;
      if (newVideoId !== oldVideoId) q.videos[currentVideoIndex].channel = '';
      q.title = newTitle;
      break;
    }
  }

  saveData();

  currentQuestion.videos[currentVideoIndex].videoId = newVideoId || '';
  currentQuestion.videos[currentVideoIndex].start = newStart;
  currentQuestion.videos[currentVideoIndex].end = newEnd;
  currentQuestion.videos[currentVideoIndex].channel = channelToClear;
  currentQuestion.title = newTitle;

  const hasVideoNow = newVideoId ? true : false;
  document.getElementById('questionTitle').innerHTML = `${newTitle}${!hasVideoNow ? ' <span class="no-video-dot inline-dot" title="Video mavjud emas"></span>' : ''}`;
  document.getElementById('breadQuestion').textContent = newTitle;
  document.getElementById('startTime').value = secondsToMmss(newStart);
  document.getElementById('endTime').value = secondsToMmss(newEnd);

  renderSourceTabs(currentQuestion);
  renderTickets();
  showToast("O'zgarishlar saqlandi ✓", "success");
  if (newVideoId) {
    loadVideo(newVideoId, newStart, newEnd);
  } else {
    applyVideoSource(); // reload empty placeholder
  }
}

function deleteCurrentVideo() {
  if (!currentQuestion) return;
  if (!confirm("Bu savolni o'chirmoqchimisiz?")) return;

  for (const t of appData) {
    const idx = t.questions.findIndex(q => q.id === currentQuestion.id);
    if (idx !== -1) {
      t.questions.splice(idx, 1);
      if (t.questions.length === 0) {
        appData = appData.filter(x => x.ticket !== t.ticket);
      }
      break;
    }
  }

  saveData();
  renderTickets();
  updateStats();
  showWelcome();
  showToast("Savol o'chirildi", "success");
}

function addNewSourceToCurrent() {
  if (!currentQuestion) return;
  const url = document.getElementById('newSourceUrl').value.trim();
  const videoId = extractVideoId(url);
  if (!videoId) {
    showToast("Noto'g'ri YouTube havola!", "error");
    return;
  }
  
  let channel = '';
  const channelMatch = url.match(/\((.*?)\)/);
  if (channelMatch) {
    channel = channelMatch[1].trim();
  }

  if (!currentQuestion.videos) currentQuestion.videos = [];
  
  currentQuestion.videos.push({
    videoId: videoId,
    channel: channel,
    start: 0,
    end: 0
  });

  saveData();
  document.getElementById('newSourceUrl').value = '';
  showToast("Yangi manba qo'shildi ✓", "success");
  
  currentVideoIndex = currentQuestion.videos.length - 1;
  renderSourceTabs(currentQuestion);
  applyVideoSource();
}

// ===== YANGI SAVOL QO'SHISH MODALI =====
function openAddModal() {
  document.getElementById('addModal').classList.add('active');
  document.getElementById('modalTicket').value = '';
  document.getElementById('modalTitle').value = '';
  document.getElementById('modalUrl').value = '';
  document.getElementById('modalStart').value = 0;
  document.getElementById('modalEnd').value = 0;
}

function closeModal() {
  document.getElementById('addModal').classList.remove('active');
}

function addNewQuestion() {
  const ticketNum = parseInt(document.getElementById('modalTicket').value);
  const title = document.getElementById('modalTitle').value.trim();
  const url = document.getElementById('modalUrl').value;
  const start = parseInt(document.getElementById('modalStart').value) || 0;
  const end = parseInt(document.getElementById('modalEnd').value) || 0;

  if (!ticketNum || ticketNum < 1) {
    showToast("Bilet raqamini kiriting!", "error");
    return;
  }
  if (!title) {
    showToast("Savol matnini kiriting!", "error");
    return;
  }

  const videoId = extractVideoId(url);
  if (!videoId) {
    showToast("Noto'g'ri YouTube havola!", "error");
    return;
  }

  let ticket = appData.find(t => t.ticket === ticketNum);
  if (!ticket) {
    ticket = { ticket: ticketNum, questions: [] };
    appData.push(ticket);
    appData.sort((a, b) => a.ticket - b.ticket);
  }

  const qNum = ticket.questions.length + 1;
  const newQ = {
    id: `${ticketNum}-${qNum}-${Date.now()}`,
    title: title,
    videos: [{ videoId: videoId, channel: '', start: start, end: end }]
  };

  ticket.questions.push(newQ);
  saveData();
  renderTickets();
  updateStats();
  closeModal();
  showToast("Yangi savol qo'shildi ✓", "success");
  selectQuestion(newQ.id);
}

// ===== SIDEBAR MOBILE =====
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

// ===== TOAST XABAR =====
function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = (type === 'success' ? '✓ ' : '⚠ ') + message;
  toast.className = `toast ${type} show`;
  setTimeout(() => { toast.classList.remove('show'); }, 2500);
}

// ===== IMPORT MODAL =====
function openImportModal(isExport = false) {
  document.getElementById('importModal').classList.add('active');
  const textarea = document.getElementById('importTextarea');
  textarea.value = '';
  
  const titleEl = document.querySelector('#importModal h3');
  const descEl = document.querySelector('#importModal p');
  const actionBtn = document.querySelector('#importModal .modal-actions .btn-accent');
  
  if (isExport) {
    if (titleEl) titleEl.textContent = "📤 Ma'lumotlarni Eksport Qilish";
    if (descEl) descEl.innerHTML = "Quyidagi matnni to'liq belgilab (Ctrl+A) nusxalang (Ctrl+C) va Excel/Google Sheets'ga joylang (Paste):";
    if (actionBtn) actionBtn.style.display = 'none';
  } else {
    if (titleEl) titleEl.textContent = "📥 Ma'lumotlarni Import Qilish";
    if (descEl) descEl.innerHTML = "Excel yoki Google Sheets'dan 4 ta ustunni nusxalab shu yerga tashlang:<br><strong>Bilet № | Savol | Turi | YouTube Manbalar</strong>";
    if (actionBtn) actionBtn.style.display = 'inline-block';
  }
}

function closeImportModal() {
  document.getElementById('importModal').classList.remove('active');
}

function exportDataToTSV() {
  let tsv = "Bilet №\tSavol\tTuri\tYouTube Manbalar\n";
  
  appData.forEach(ticket => {
    ticket.questions.forEach(q => {
      const ticketNumCell = `Bilet №${ticket.ticket}`;
      const titleCell = q.title;
      const typeCell = ""; // empty
      
      let sourceCell = "";
      if (q.videos && q.videos.length > 0) {
        const videoLines = q.videos.map(v => {
          if (!v.videoId) return "";
          return `https://youtube.com/watch?v=${v.videoId}${v.channel ? ` (${v.channel})` : ''}`;
        }).filter(line => line !== "");
        sourceCell = videoLines.join("\n");
      }
      
      const formatCell = (val) => {
        if (val.includes("\n") || val.includes("\t") || val.includes('"')) {
          return `"${val.replace(/"/g, '""')}"`;
        }
        return val;
      };
      
      tsv += `${formatCell(ticketNumCell)}\t${formatCell(titleCell)}\t${formatCell(typeCell)}\t${formatCell(sourceCell)}\n`;
    });
  });
  
  openImportModal(true);
  const ta = document.getElementById('importTextarea');
  ta.value = tsv;
  ta.select();
  
  showToast("Jadval eksport qilindi. Ctrl+C orqali nusxalashingiz mumkin!", "success");
}

function processImport() {
  const text = document.getElementById('importTextarea').value.trim();
  if (!text) {
    showToast("Ma'lumot kiritilmadi!", "error");
    return;
  }

  // Pre-process text to handle newlines inside double quotes from Excel/Sheets
  let cleanText = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === '\n' && inQuotes) {
      cleanText += ' '; // replace inner newlines with spaces
    } else {
      cleanText += char;
    }
  }

  const lines = cleanText.split('\n');
  let newTicketsMap = new Map();
  let addedCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    
    // Sarlavhani o'tkazib yuborish
    if (i === 0 && (line.toLowerCase().includes('bilet') || line.toLowerCase().includes('savol'))) continue;

    const cols = line.split('\t');
    if (cols.length < 2) continue; // Kamida 2 ta ustun kerak (Bilet № va Savol)

    const ticketNumStr = cols[0].trim();
    const tMatch = ticketNumStr.match(/\d+/);
    if (!tMatch) continue;
    const ticketNum = parseInt(tMatch[0]);

    const title = cols[1].trim();
    if (!title) continue;
    
    // Remove quotes around column text if they exist
    let ytSource = (cols.length >= 4 && cols[3]) ? cols[3].trim() : "";
    if (ytSource.startsWith('"') && ytSource.endsWith('"')) {
      ytSource = ytSource.substring(1, ytSource.length - 1);
    }
    
    let videos = [];
    if (ytSource) {
      // Improve regex to catch all possible youtube link types and the channel name globally
      const regex = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})(?:[^\S\n]*\((.*?)\))?/g;
      let match;
      while ((match = regex.exec(ytSource)) !== null) {
        videos.push({
          videoId: match[1],
          channel: match[2] ? match[2].trim() : '',
          start: 0,
          end: 0
        });
      }

      if (videos.length === 0) {
        const singleId = extractVideoId(ytSource);
        if (singleId) videos.push({ videoId: singleId, channel: '', start: 0, end: 0 });
      }
    }

    if (!newTicketsMap.has(ticketNum)) {
      newTicketsMap.set(ticketNum, { ticket: ticketNum, questions: [] });
    }

    const ticket = newTicketsMap.get(ticketNum);
    const qNum = ticket.questions.length + 1;
    ticket.questions.push({
      id: `${ticketNum}-${qNum}-${Date.now()}-${Math.floor(Math.random()*1000)}`,
      title: title,
      videos: videos
    });
    addedCount++;
  }

  if (addedCount === 0) {
    showToast("Hech qanday ma'lumot topilmadi. Format (Tab) bilan ajratilganligini tekshiring.", "error");
    return;
  }

  const parsedData = Array.from(newTicketsMap.values()).sort((a, b) => a.ticket - b.ticket);
  console.log("📥 PARSED DATA:", parsedData); // Debug uchun

  if (confirm(`Jami ${addedCount} ta savol topildi. Eski ma'lumotlar o'chib, yangilari saqlansinmi?`)) {
    appData = parsedData;
    saveData();
    renderTickets();
    updateStats();
    showWelcome();
    closeImportModal();
    showToast("Ma'lumotlar muvaffaqiyatli import qilindi ✓", "success");
  }
}

// ===== THEME TOGGLE =====
function initTheme() {
  const saved = localStorage.getItem('anatomyTheme') || 'dark';
  applyTheme(saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'light' ? 'dark' : 'light';
  applyTheme(next);
  localStorage.setItem('anatomyTheme', next);
  showToast(next === 'dark' ? '🌙 Dark rejim' : '☀️ Light rejim', 'success');
}

function applyTheme(theme) {
  if (theme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  const btn = document.getElementById('themeToggle');
  if (btn) btn.textContent = theme === 'light' ? '☀️' : '🌙';
}

// ===== EVENT LISTENERS =====
document.addEventListener('click', (e) => {
  if (e.target.id === 'addModal') closeModal();
  if (e.target.id === 'importModal') closeImportModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeModal();
    if (typeof closeImportModal === 'function') closeImportModal();
  }
});

// ===== NAVIGATION, NOTES & PROGRESS TRACKING =====

// Flat list of all questions helper
function getFlatQuestions() {
  const list = [];
  appData.forEach(ticket => {
    ticket.questions.forEach(q => {
      list.push(q);
    });
  });
  return list;
}

function prevQuestion() {
  if (!currentQuestion) return;
  const flat = getFlatQuestions();
  if (flat.length === 0) return;
  const idx = flat.findIndex(q => q.id === currentQuestion.id);
  if (idx === -1) return;
  
  const prevIdx = (idx - 1 + flat.length) % flat.length;
  selectQuestion(flat[prevIdx].id);
}

function nextQuestion() {
  if (!currentQuestion) return;
  const flat = getFlatQuestions();
  if (flat.length === 0) return;
  const idx = flat.findIndex(q => q.id === currentQuestion.id);
  if (idx === -1) return;
  
  const nextIdx = (idx + 1) % flat.length;
  selectQuestion(flat[nextIdx].id);
}

// Progress tracking logic
function toggleQuestionLearnt() {
  if (!currentQuestion) return;
  const qId = currentQuestion.id;
  let learntList = [];
  try {
    learntList = JSON.parse(localStorage.getItem('anatomyLearntQuestions')) || [];
  } catch (e) {
    learntList = [];
  }

  const idx = learntList.indexOf(qId);
  if (idx === -1) {
    learntList.push(qId);
    showToast("Savol o'rganildi deb belgilandi ✔️", "success");
  } else {
    learntList.splice(idx, 1);
    showToast("Savol o'rganilmoqda holatiga qaytarildi ⏳", "success");
  }

  localStorage.setItem('anatomyLearntQuestions', JSON.stringify(learntList));
  updateLearntButtonState();
  renderTickets();
}

function updateLearntButtonState() {
  const btn = document.getElementById('learntToggleBtn');
  if (!btn || !currentQuestion) return;
  
  let learntList = [];
  try {
    learntList = JSON.parse(localStorage.getItem('anatomyLearntQuestions')) || [];
  } catch (e) {
    learntList = [];
  }

  const isLearnt = learntList.includes(currentQuestion.id);
  if (isLearnt) {
    btn.textContent = "O'rgandim ✔️";
    btn.classList.add('learnt');
  } else {
    btn.textContent = "O'rganilmoqda ⏳";
    btn.classList.remove('learnt');
  }
}

// Notes Section Logic
function toggleNotesPanel() {
  const section = document.getElementById('notesSection');
  const body = document.getElementById('notesBody');
  if (!section || !body) return;
  
  const isHidden = body.style.display === 'none';
  if (isHidden) {
    body.style.display = 'block';
    section.classList.add('expanded');
  } else {
    body.style.display = 'none';
    section.classList.remove('expanded');
  }
}

function loadQuestionNote() {
  const textarea = document.getElementById('noteTextarea');
  if (!textarea || !currentQuestion) return;
  
  let notes = {};
  try {
    notes = JSON.parse(localStorage.getItem('anatomyNotes')) || {};
  } catch (e) {
    notes = {};
  }
  
  textarea.value = notes[currentQuestion.id] || "";
}

// Setup Auto-save for notes
document.addEventListener('DOMContentLoaded', () => {
  const textarea = document.getElementById('noteTextarea');
  if (textarea) {
    textarea.addEventListener('input', () => {
      if (!currentQuestion) return;
      let notes = {};
      try {
        notes = JSON.parse(localStorage.getItem('anatomyNotes')) || {};
      } catch (e) {
        notes = {};
      }
      
      notes[currentQuestion.id] = textarea.value;
      localStorage.setItem('anatomyNotes', JSON.stringify(notes));
    });
  }
});

// Keyboard Shortcuts Listener
document.addEventListener('keydown', (e) => {
  // Prevent shortcuts when user is typing in inputs or textareas
  const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
  if (activeTag === 'input' || activeTag === 'textarea') {
    return;
  }

  if (e.ctrlKey && e.key === 'ArrowRight') {
    e.preventDefault();
    nextQuestion();
  } else if (e.ctrlKey && e.key === 'ArrowLeft') {
    e.preventDefault();
    prevQuestion();
  }
});

// ===== START =====
document.addEventListener('DOMContentLoaded', init);
