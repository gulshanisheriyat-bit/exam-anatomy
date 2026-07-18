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

// Supabase and auth state
const useSupabase = window.SUPABASE_CONFIG && window.SUPABASE_CONFIG.url && window.SUPABASE_CONFIG.anonKey;
let supabaseClient = null;
if (useSupabase) {
  supabaseClient = supabase.createClient(window.SUPABASE_CONFIG.url, window.SUPABASE_CONFIG.anonKey);
}

let currentUserSession = null;
let learntQuestions = [];
let bookmarkedQuestions = [];
let questionNotes = {};

// ===== DATABASE ADAPTER LAYER =====

async function apiSignUp(email, password) {
  if (useSupabase) {
    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) throw error;
    if (data.user) {
      const { error: profileError } = await supabaseClient
        .from('profiles')
        .insert([{ id: data.user.id, role: 'user' }]);
      if (profileError) console.error("Error creating profile:", profileError);
    }
    return data;
  } else {
    let mockUsers = JSON.parse(localStorage.getItem('anatomyMockUsers')) || [];
    if (mockUsers.some(u => u.email === email)) {
      throw new Error("Bu email allaqachon ro'yxatdan o'tgan.");
    }
    const role = (email === 'admin@gmail.com' || email.startsWith('admin@')) ? 'admin' : 'user';
    const newUser = { id: 'mock-' + Date.now(), email, password, role };
    mockUsers.push(newUser);
    localStorage.setItem('anatomyMockUsers', JSON.stringify(mockUsers));
    return { user: newUser };
  }
}

async function apiSignIn(email, password) {
  if (useSupabase) {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    const { data: profile, error: profileError } = await supabaseClient
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .single();
    let role = 'user';
    if (profile && !profileError) {
      role = profile.role;
    }
    currentUserSession = { user: data.user, role };
    return currentUserSession;
  } else {
    let mockUsers = JSON.parse(localStorage.getItem('anatomyMockUsers')) || [];
    const user = mockUsers.find(u => u.email === email && u.password === password);
    if (!user) {
      throw new Error("Email yoki parol noto'g'ri.");
    }
    currentUserSession = { user: { id: user.id, email: user.email }, role: user.role };
    localStorage.setItem('anatomyMockSession', JSON.stringify(currentUserSession));
    return currentUserSession;
  }
}

async function apiSignOut() {
  if (useSupabase) {
    await supabaseClient.auth.signOut();
  } else {
    localStorage.removeItem('anatomyMockSession');
  }
  currentUserSession = null;
  isAdmin = false;
  learntQuestions = [];
  bookmarkedQuestions = [];
  questionNotes = {};
}

async function apiLoadProgress() {
  if (!currentUserSession || !currentUserSession.user) return;
  
  if (useSupabase) {
    const { data, error } = await supabaseClient
      .from('user_progress')
      .select('question_id, is_learnt, is_bookmarked, note')
      .eq('user_id', currentUserSession.user.id);
    if (error) {
      console.error("Error loading progress from Supabase:", error);
      return;
    }
    learntQuestions = [];
    bookmarkedQuestions = [];
    questionNotes = {};
    if (data) {
      data.forEach(row => {
        if (row.is_learnt) learntQuestions.push(row.question_id);
        if (row.is_bookmarked) bookmarkedQuestions.push(row.question_id);
        if (row.note) questionNotes[row.question_id] = row.note;
      });
    }
  } else {
    const userId = currentUserSession.user.id;
    let progress = JSON.parse(localStorage.getItem('anatomyMockProgress_' + userId)) || { learnt: [], bookmarked: [], notes: {} };
    learntQuestions = progress.learnt || [];
    bookmarkedQuestions = progress.bookmarked || [];
    questionNotes = progress.notes || {};
  }
}

async function apiSaveProgress(questionId, fields) {
  if (!currentUserSession || !currentUserSession.user) return;

  // Update local memory state first
  if ('is_learnt' in fields) {
    const idx = learntQuestions.indexOf(questionId);
    if (fields.is_learnt) {
      if (idx === -1) learntQuestions.push(questionId);
    } else {
      if (idx !== -1) learntQuestions.splice(idx, 1);
    }
  }
  if ('is_bookmarked' in fields) {
    const idx = bookmarkedQuestions.indexOf(questionId);
    if (fields.is_bookmarked) {
      if (idx === -1) bookmarkedQuestions.push(questionId);
    } else {
      if (idx !== -1) bookmarkedQuestions.splice(idx, 1);
    }
  }
  if ('note' in fields) {
    questionNotes[questionId] = fields.note;
  }

  if (useSupabase) {
    const upsertData = {
      user_id: currentUserSession.user.id,
      question_id: questionId,
      ...fields
    };
    const { error } = await supabaseClient
      .from('user_progress')
      .upsert(upsertData, { onConflict: 'user_id,question_id' });
    if (error) {
      console.error("Error saving progress to Supabase:", error);
    }
  } else {
    const userId = currentUserSession.user.id;
    let progress = {
      learnt: learntQuestions,
      bookmarked: bookmarkedQuestions,
      notes: questionNotes
    };
    localStorage.setItem('anatomyMockProgress_' + userId, JSON.stringify(progress));
  }
  updateUserProgress();
}

// ===== INIT =====
async function init() {
  initTheme();
  await loadData();
  
  // Set DB mode text in sidebar footer
  const modeText = document.getElementById('dbModeText');
  if (modeText) {
    modeText.textContent = useSupabase ? "⚡ Supabase DB" : "💾 LocalStorage";
  }

  await checkAuthSession();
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
          const isLearnt = learntQuestions.includes(q.id);
          const isBookmarked = bookmarkedQuestions.includes(q.id);
          return `
            <div class="question-item ${currentQuestion && currentQuestion.id === q.id ? 'active' : ''} ${isLearnt ? 'learnt-item' : ''}" 
                 onclick="selectQuestion('${q.id}')" id="q-${q.id}">
              <span class="q-num">${i + 1}</span>
              <div style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;">
                <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;">${q.title}</div>
                ${!hasVideo ? '<span class="no-video-dot" title="Video mavjud emas"></span>' : ''}
                ${firstChannel ? `<div style="font-size:0.68rem;color:var(--text-muted);margin-top:2px;">📺 ${firstChannel}</div>` : ''}
              </div>
              ${isBookmarked ? '<span class="bookmark-indicator" title="Saqlangan">🔖</span>' : ''}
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
  updateBookmarkButtonState();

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
function applyAdminState() {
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
      document.getElementById('adminVideoUrl').value = v.videoId ? `https://youtube.com/watch?v=${v.videoId}` : '';
      document.getElementById('adminStart').value = secondsToMmss(v.start);
      document.getElementById('adminEnd').value = secondsToMmss(v.end);
      document.getElementById('adminTitle').value = currentQuestion.title;
    }
  } else {
    document.body.classList.remove('admin-mode');
    if (btn) btn.classList.remove('btn-accent');
    const addBtn = document.getElementById('addQuestionBtn');
    if (addBtn) addBtn.remove();
  }

  if (currentQuestion) renderSourceTabs(currentQuestion);
}

function toggleAdmin() {
  if (!isAdmin) {
    const pw = prompt("Admin parolini kiriting:");
    if (pw !== "Akbarjon2007") {
      showToast("Noto'g'ri parol!", "error");
      return;
    }
    isAdmin = true;
    localStorage.setItem('isAdmin', 'true');
    showToast("Admin rejim yoqildi", "success");
  } else {
    logoutAdmin();
    return;
  }
  applyAdminState();
}

function logoutAdmin() {
  isAdmin = false;
  localStorage.removeItem('isAdmin');
  showToast("Admin rejimidan chiqildi", "success");
  location.reload();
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

// ===== AUTH UI & LOGIC HANDLERS =====

function switchAuthTab(tab) {
  const tabLogin = document.getElementById('tabLogin');
  const tabRegister = document.getElementById('tabRegister');
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');

  if (tab === 'login') {
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    loginForm.style.display = 'flex';
    registerForm.style.display = 'none';
  } else {
    tabLogin.classList.remove('active');
    tabRegister.classList.add('active');
    loginForm.style.display = 'none';
    registerForm.style.display = 'flex';
  }
}

async function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  try {
    showToast("Tizimga kirilmoqda...", "success");
    await apiSignIn(email, password);
    showToast("Tizimga muvaffaqiyatli kirdingiz!", "success");
    await checkAuthSession();
    
    // Clear form fields
    document.getElementById('loginEmail').value = '';
    document.getElementById('loginPassword').value = '';
  } catch (error) {
    showToast(error.message || "Kirishda xatolik yuz berdi.", "error");
  }
}

async function handleRegister(event) {
  event.preventDefault();
  const email = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;
  const confirmPassword = document.getElementById('registerConfirmPassword').value;

  if (password !== confirmPassword) {
    showToast("Parollar mos kelmadi!", "error");
    return;
  }

  try {
    showToast("Ro'yxatdan o'tilmoqda...", "success");
    await apiSignUp(email, password);
    showToast("Muvaffaqiyatli ro'yxatdan o'tdingiz! Endi tizimga kiring.", "success");
    switchAuthTab('login');
    
    // Clear form fields
    document.getElementById('registerEmail').value = '';
    document.getElementById('registerPassword').value = '';
    document.getElementById('registerConfirmPassword').value = '';
  } catch (error) {
    showToast(error.message || "Ro'yxatdan o'tishda xatolik yuz berdi.", "error");
  }
}

async function handleLogout() {
  if (confirm("Haqiqatan ham tizimdan chiqmoqchimisiz?")) {
    await apiSignOut();
    showToast("Tizimdan chiqildi.", "success");
    location.reload();
  }
}

function updateUserProfileBlock() {
  const emailEl = document.getElementById('userEmail');
  if (emailEl && currentUserSession && currentUserSession.user) {
    emailEl.textContent = currentUserSession.user.email;
    emailEl.title = currentUserSession.user.email;
  }
  updateUserProgress();
}

function updateUserProgress() {
  const flatQuestions = getFlatQuestions();
  const total = flatQuestions.length;
  if (total === 0) return;
  const learntCount = learntQuestions.filter(id => flatQuestions.some(q => q.id === id)).length;
  const percent = Math.round((learntCount / total) * 100);
  
  const percentLabel = document.getElementById('userProgressPercent');
  const barFill = document.getElementById('userProgressBarFill');
  if (percentLabel) percentLabel.textContent = `${percent}%`;
  if (barFill) barFill.style.width = `${percent}%`;
}

async function checkAuthSession() {
  if (useSupabase) {
    try {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (session) {
        const { data: profile } = await supabaseClient
          .from('profiles')
          .select('role')
          .eq('id', session.user.id)
          .single();
        let role = 'user';
        if (profile) role = profile.role;
        currentUserSession = { user: session.user, role };
        isAdmin = (role === 'admin');
      } else {
        currentUserSession = null;
        isAdmin = false;
      }
    } catch (e) {
      console.error("Auth status loading failed:", e);
      currentUserSession = null;
      isAdmin = false;
    }
  } else {
    const sessionStr = localStorage.getItem('anatomyMockSession');
    if (sessionStr) {
      currentUserSession = JSON.parse(sessionStr);
      isAdmin = (currentUserSession.role === 'admin');
    } else {
      currentUserSession = null;
      isAdmin = false;
    }
  }

  const authModal = document.getElementById('authModal');
  if (currentUserSession) {
    if (authModal) authModal.style.display = 'none';
    await apiLoadProgress();
    updateUserProfileBlock();
    applyAdminState();
    renderTickets();
    updateStats();
  } else {
    if (authModal) authModal.style.display = 'flex';
  }
}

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
async function toggleQuestionLearnt() {
  if (!currentQuestion) return;
  const qId = currentQuestion.id;
  const isLearnt = learntQuestions.includes(qId);

  await apiSaveProgress(qId, { is_learnt: !isLearnt });
  
  if (!isLearnt) {
    showToast("Savol o'rganildi deb belgilandi ✔️", "success");
  } else {
    showToast("Savol o'rganilmoqda holatiga qaytarildi ⏳", "success");
  }

  updateLearntButtonState();
  renderTickets();
}

function updateLearntButtonState() {
  const btn = document.getElementById('learntToggleBtn');
  if (!btn || !currentQuestion) return;
  
  const isLearnt = learntQuestions.includes(currentQuestion.id);
  if (isLearnt) {
    btn.textContent = "O'rgandim ✔️";
    btn.classList.add('learnt');
  } else {
    btn.textContent = "O'rganilmoqda ⏳";
    btn.classList.remove('learnt');
  }
}

// Bookmarks logic
async function toggleQuestionBookmarked() {
  if (!currentQuestion) return;
  const qId = currentQuestion.id;
  const isBookmarked = bookmarkedQuestions.includes(qId);
  
  await apiSaveProgress(qId, { is_bookmarked: !isBookmarked });
  
  if (!isBookmarked) {
    showToast("Savol saqlanganlar ro'yxatiga qo'shildi 🔖", "success");
  } else {
    showToast("Savol saqlanganlar ro'yxatidan olib tashlandi", "success");
  }
  
  updateBookmarkButtonState();
  renderTickets();
}

function updateBookmarkButtonState() {
  const btn = document.getElementById('bookmarkToggleBtn');
  if (!btn || !currentQuestion) return;
  
  const isBookmarked = bookmarkedQuestions.includes(currentQuestion.id);
  if (isBookmarked) {
    btn.classList.add('bookmarked');
    btn.title = "Saqlangan (Olib tashlash)";
  } else {
    btn.classList.remove('bookmarked');
    btn.title = "Saqlab qo'yish";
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
  textarea.value = questionNotes[currentQuestion.id] || "";
}

// Setup Auto-save for notes with debounce
let notesTimeout = null;
function handleNotesInput() {
  if (!currentQuestion) return;
  const noteText = document.getElementById('noteTextarea').value;
  
  if (notesTimeout) clearTimeout(notesTimeout);
  notesTimeout = setTimeout(async () => {
    await apiSaveProgress(currentQuestion.id, { note: noteText });
  }, 500);
}

// ===== START =====
document.addEventListener('DOMContentLoaded', init);
document.addEventListener('DOMContentLoaded', () => {
  const textarea = document.getElementById('noteTextarea');
  if (textarea) {
    textarea.addEventListener('input', handleNotesInput);
  }
});
