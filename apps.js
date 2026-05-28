// ==========================================
// 1. CONFIGURATION & STATE MANAGEMENT
// ==========================================
const GITHUB_CONFIG = {
    username: "ParagiMaca",
    repo: "komikxvideo",
    videoPath: "video_data.json",
    mangaPath: "manga_data.json"
};

// Application State
let activeMainTab = "komik"; // "komik" atau "video"
let currentScreenState = "catalog"; // "catalog", "detail", "reader"

// Data State
let allVideoRecords = [];
let allMangaRecords = [];
let videoFileSha = null;
let mangaFileSha = null;

// Comic State Tracker
let currentSelectedManga = null;
let currentSelectedChapter = null;
let currentReaderMode = "webtoon"; // "webtoon" atau "manga"
let currentMangaPageIdx = 0;
let currentNavMangaType = "all";

// Configuration ImgBB untuk upload cover/halaman komik baru (opsional/bisa disesuaikan)
const IMGBB_API_KEY = "3b0a2c94ba0cd583dfb609c25fba0b99"; 

// Mengambil Token dari browser lokal HP/PC Anda
function getAuthToken() {
    return localStorage.getItem('komikxvideo_github_token') || "";
}

// Inisialisasi Aplikasi Saat Halaman Selesai Dimuat
window.onload = function() {
    if (!getAuthToken()) {
        console.warn("Sistem berjalan dalam mode baca. Atur kunci admin di menu pengaturan.");
    }
    // Muat data dari kedua repositori sekaligus
    loadVideoDatabase();
    loadMangaDatabase();
};

// ==========================================
// 2. MAIN NAVIGATION & TAB CONTROLLER
// ==========================================
function switchMainTab(tabName) {
    activeMainTab = tabName;
    
    // Switch Active Button Class
    document.getElementById('tab-komik-btn').classList.toggle('active', tabName === 'komik');
    document.getElementById('tab-video-btn').classList.toggle('active', tabName === 'video');
    
    // Switch Active Section View
    document.getElementById('section-komik').classList.toggle('active', tabName === 'komik');
    document.getElementById('section-video').classList.toggle('active', tabName === 'video');

    // Reset screen state ke katalog utama saat ganti tab
    handleBackToCatalog();
}

function navigateToScreen(state) {
    currentScreenState = state;
    
    // Control Views inside Comic Section
    document.getElementById('manga-catalog-view').style.display = state === 'catalog' ? 'block' : 'none';
    document.getElementById('manga-detail-view').style.display = state === 'detail' ? 'block' : 'none';
    document.getElementById('manga-reader-view').style.display = state === 'reader' ? 'block' : 'none';
    
    // Handle Floating Buttons Scroller (Hanya muncul di Reader Komik)
    const floatScroller = document.getElementById('floating-controls');
    if (floatScroller) {
        floatScroller.style.display = (state === 'reader' && activeMainTab === 'komik') ? 'flex' : 'none';
    }

    // Mengelola tombol back pada header
    document.getElementById('back-btn').style.display = state === 'catalog' ? 'none' : 'block';
    
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleBackAction() {
    if (activeMainTab === 'komik') {
        if (currentScreenState === 'reader') {
            navigateToScreen('detail');
        } else if (currentScreenState === 'detail') {
            navigateToScreen('catalog');
        }
    }
}

function handleBackToCatalog() {
    navigateToScreen('catalog');
}

// Mengatur Aksi Tombol Tambah di Header Berdasarkan Tab yang Aktif
function openCreateAction() {
    if (activeMainTab === 'video') {
        openVideoModal('create');
    } else if (activeMainTab === 'komik') {
        openMangaCreateModal();
    }
}

// ==========================================
// 3. BASE64 HELPER FUNCTIONS (UTF-8 SAFE)
// ==========================================
function decodeBase64Utf8(base64Str) {
    const cleanedBase64 = base64Str.replace(/\s/g, '');
    const binaryString = atob(cleanedBase64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
}

function encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

// ==========================================
// 4. DATABASE API INTEGRATION (GITHUB)
// ==========================================

// --- VIDEO DATABASE ---
async function loadVideoDatabase() {
    const url = `https://api.github.com/repos/${GITHUB_CONFIG.username}/${GITHUB_CONFIG.repo}/contents/${GITHUB_CONFIG.videoPath}`;
    const gridEl = document.getElementById('video-grid');
    
    try {
        const response = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
        if (!response.ok) throw new Error("Gagal mengambil berkas database video.");
        
        const data = await response.json();
        videoFileSha = data.sha;
        
        const decodedContent = decodeBase64Utf8(data.content);
        allVideoRecords = JSON.parse(decodedContent);
        
        filterAndSortVideo();
    } catch (err) {
        console.error(err);
        gridEl.innerHTML = `<p class="status-msg" style="color:#ef4444;">Gagal memuat data video: ${err.message}</p>`;
    }
}

// --- MANGA DATABASE ---
async function loadMangaDatabase() {
    const url = `https://api.github.com/repos/${GITHUB_CONFIG.username}/${GITHUB_CONFIG.repo}/contents/${GITHUB_CONFIG.mangaPath}`;
    const containerEl = document.getElementById('manga-container');
    
    try {
        const response = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
        if (!response.ok) throw new Error("Gagal mengambil berkas database komik.");
        
        const data = await response.json();
        mangaFileSha = data.sha;
        
        const decodedContent = decodeBase64Utf8(data.content);
        allMangaRecords = JSON.parse(decodedContent);
        
        populateMangaGenresDropdown();
        renderMangaCatalog();
    } catch (err) {
        console.error(err);
        containerEl.innerHTML = `<p class="status-msg" style="color:#ef4444;">Gagal memuat data komik: ${err.message}</p>`;
    }
}

// --- COMMIT CENTRAL SYNC TO GITHUB ---
async function syncDatabaseToGitHub(type, payloadData, targetSha) {
    const token = getAuthToken();
    if (!token) {
        alert("Aksi Ditolak: Kunci Admin GitHub belum diatur/tidak sah!");
        return false;
    }

    const pathFile = type === 'video' ? GITHUB_CONFIG.videoPath : GITHUB_CONFIG.mangaPath;
    const url = `https://api.github.com/repos/${GITHUB_CONFIG.username}/${GITHUB_CONFIG.repo}/contents/${pathFile}`;
    
    const commitBody = {
        message: `Dashboard Update: Sinkronisasi data ${type} otomatis`,
        content: encodeBase64Utf8(JSON.stringify(payloadData, null, 2)),
        sha: targetSha
    };

    try {
        const res = await fetch(url, {
            method: 'PUT',
            headers: {
                'Authorization': `token ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(commitBody)
        });

        if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.message || "Gagal melakukan commit perubahan ke GitHub.");
        }
        
        // Perbarui SHA lokal setelah berhasil commit
        const resData = await res.json();
        if (type === 'video') {
            videoFileSha = resData.content.sha;
            allVideoRecords = payloadData;
        } else {
            mangaFileSha = resData.content.sha;
            allMangaRecords = payloadData;
        }
        return true;
    } catch (err) {
        alert(`Gagal Sinkronisasi GitHub: ${err.message}`);
        return false;
    }
}

// ==========================================
// 5. LOGIC MODULE: DIRECTORI VIDEO
// ==========================================
function renderVideoCards(records) {
    const gridEl = document.getElementById('video-grid');
    gridEl.innerHTML = "";
    
    if (records.length === 0) {
        gridEl.innerHTML = '<p class="status-msg">Tidak ada data video ditemukan.</p>';
        return;
    }

    records.forEach(item => {
        const card = document.createElement('div');
        card.className = "video-card";
        
        const thumbSrc = item.thumbnail || "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500";
        
        card.innerHTML = `
            <div class="thumb-container">
                <img src="${thumbSrc}" alt="Thumbnail Video" onerror="this.src='https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500'">
                <span class="video-tag-badge">${item.tag || 'Video'}</span>
                <button class="card-edit-btn" onclick="event.stopPropagation(); openVideoModal('edit', '${item.id}')">
                    <i class="fa-solid fa-pen-to-square"></i>
                </button>
            </div>
            <div class="video-info-box">
                <h4 class="video-title">${item.title}</h4>
                <div class="video-links-wrapper">
                    ${item.links && item.links.length > 0 ? item.links.map((linkObj, idx) => `
                        <a href="${linkObj.url}" target="_blank" class="video-action-link-btn">
                            <i class="fa-solid fa-arrow-up-right-from-square"></i> ${linkObj.label || `Server ${idx + 1}`}
                        </a>
                    `).join('') : '<span style="font-size:0.75rem; color:#71717a">Tidak ada tautan link</span>'}
                </div>
            </div>
        `;
        gridEl.appendChild(card);
    });
}

function filterAndSortVideo() {
    let result = [...allVideoRecords];
    const searchVal = document.getElementById('video-search-input').value.toLowerCase().trim();
    const sortVal = document.getElementById('video-sort-select').value;

    // Filter Pencarian
    if (searchVal) {
        result = result.filter(v => 
            v.title.toLowerCase().includes(searchVal) || 
            (v.tag && v.tag.toLowerCase().includes(searchVal)) ||
            (v.genre && v.genre.toLowerCase().includes(searchVal))
        );
    }

    // Pengurutan (Sorting)
    if (sortVal === "terbaru") {
        result.sort((a, b) => b.id - a.id);
    } else if (sortVal === "lama") {
        result.sort((a, b) => a.id - b.id);
    } else if (sortVal === "az") {
        result.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortVal === "populer") {
        result.sort((a, b) => (b.links ? b.links.length : 0) - (a.links ? a.links.length : 0));
    }

    renderVideoCards(result);
}

// Form Manajemen Modal Video
function openVideoModal(mode, id = null) {
    const modal = document.getElementById('video-modal');
    modal.style.display = "flex";
    document.getElementById('video-modal-error').style.display = "none";
    
    const linksContainer = document.getElementById('video-links-container');
    linksContainer.innerHTML = "";

    if (mode === 'create') {
        document.getElementById('video-modal-title').innerText = "Tambah Video Baru";
        document.getElementById('form-video-id').value = "";
        document.getElementById('form-video-title').value = "";
        document.getElementById('form-video-tag').value = "";
        document.getElementById('form-video-thumb-url').value = "";
        document.getElementById('form-video-thumb-file').value = "";
        document.getElementById('form-video-thumb-final').value = "";
        document.getElementById('video-delete-btn').style.display = "none";
        
        addVideoLinkField("", ""); // Kasih 1 field default
    } else {
        document.getElementById('video-modal-title').innerText = "Sunting Data Video";
        document.getElementById('video-delete-btn').style.display = "block";
        
        const currentItem = allVideoRecords.find(v => v.id === id);
        if (!currentItem) return;

        document.getElementById('form-video-id').value = currentItem.id;
        document.getElementById('form-video-title').value = currentItem.title;
        document.getElementById('form-video-tag').value = currentItem.tag || "";
        
        if (currentItem.thumbnail && currentItem.thumbnail.startsWith('data:')) {
            switchVideoThumbInput('file');
            document.getElementById('form-video-thumb-final').value = currentItem.thumbnail;
        } else {
            switchVideoThumbInput('url');
            document.getElementById('form-video-thumb-url').value = currentItem.thumbnail || "";
            document.getElementById('form-video-thumb-final').value = currentItem.thumbnail || "";
        }

        if (currentItem.links && currentItem.links.length > 0) {
            currentItem.links.forEach(l => addVideoLinkField(l.label, l.url));
        } else {
            addVideoLinkField("", "");
        }
    }
}

function closeVideoModal() {
    document.getElementById('video-modal').style.display = "none";
}

function switchVideoThumbInput(type) {
    document.getElementById('v-tab-url').classList.toggle('active', type === 'url');
    document.getElementById('v-tab-file').classList.toggle('active', type === 'file');
    document.getElementById('v-thumb-url-box').style.display = type === 'url' ? 'block' : 'none';
    document.getElementById('v-thumb-file-box').style.display = type === 'file' ? 'block' : 'none';
}

function addVideoLinkField(label = "", url = "") {
    const container = document.getElementById('video-links-container');
    const row = document.createElement('div');
    row.className = "link-input-row";
    row.innerHTML = `
        <input type="text" class="link-label-input" placeholder="Label (ex: Server 1)" value="${label}">
        <input type="url" class="link-url-input" placeholder="Tautan URL Link" value="${url}">
        <button type="button" class="remove-link-row-btn" onclick="this.parentElement.remove()">✕</button>
    `;
    container.appendChild(row);
}

function handleVideoFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
        document.getElementById('form-video-thumb-final').value = e.target.result;
    };
    reader.readAsDataURL(file);
}

async function saveVideoSubmit() {
    const id = document.getElementById('form-video-id').value;
    const title = document.getElementById('form-video-title').value.trim();
    const tag = document.getElementById('form-video-tag').value.trim();
    let thumbnail = document.getElementById('form-video-thumb-final').value;
    
    const isUrlMode = document.getElementById('v-tab-url').classList.contains('active');
    if (isUrlMode) {
        thumbnail = document.getElementById('form-video-thumb-url').value.trim();
    }

    if (!title) {
        const errBanner = document.getElementById('video-modal-error');
        errBanner.innerText = "Kolom Judul video wajib diisi!";
        errBanner.style.display = "block";
        return;
    }

    // Mengumpulkan daftar link eksternal dinamis
    const linkRows = document.querySelectorAll('#video-links-container .link-input-row');
    const links = [];
    linkRows.forEach(row => {
        const lbl = row.querySelector('.link-label-input').value.trim();
        const u = row.querySelector('.link-url-input').value.trim();
        if (u) {
            links.push({ label: lbl || "Tonton", url: u });
        }
    });

    let updatedRecords = [...allVideoRecords];

    if (!id) {
        // Mode Create Baru
        const newRecord = { id: Date.now().toString(), title, tag, genre: "", thumbnail, links };
        updatedRecords.unshift(newRecord);
    } else {
        // Mode Sunting / Edit
        updatedRecords = updatedRecords.map(v => v.id === id ? { ...v, title, tag, thumbnail, links } : v);
    }

    const success = await syncDatabaseToGitHub('video', updatedRecords, videoFileSha);
    if (success) {
        closeVideoModal();
        filterAndSortVideo();
    }
}

async function deleteVideo() {
    const id = document.getElementById('form-video-id').value;
    if (!id || !confirm("Apakah Anda yakin ingin menghapus tautan video ini secara permanen?")) return;

    const updatedRecords = allVideoRecords.filter(v => v.id !== id);
    const success = await syncDatabaseToGitHub('video', updatedRecords, videoFileSha);
    if (success) {
        closeVideoModal();
        filterAndSortVideo();
    }
}


// ==========================================
// 6. LOGIC MODULE: KATALOG KOMIK (MANGA)
// ==========================================

function populateMangaGenresDropdown() {
    const genreSelect = document.getElementById('filter-manga-genre');
    if (!genreSelect) return;
    
    // Tarik list genre unik secara dinamis dari database
    const genreSet = new Set();
    allMangaRecords.forEach(m => {
        if (m.genres && Array.isArray(m.genres)) {
            m.genres.forEach(g => genreSet.add(g));
        }
    });

    genreSelect.innerHTML = '<option value="all">Semua Genre</option>';
    genreSet.forEach(g => {
        genreSelect.innerHTML += `<option value="${g}">${g}</option>`;
    });
}

function renderMangaCatalog(records = null) {
    const targetRecords = records || allMangaRecords;
    const container = document.getElementById('manga-container');
    container.innerHTML = "";

    let filtered = [...targetRecords];
    
    // Navigasi Filter Atas (Tipe: Manga, Manhwa, Manhua, Doujinshi)
    if (currentNavMangaType !== 'all') {
        filtered = filtered.filter(m => m.type && m.type.toLowerCase() === currentNavMangaType.toLowerCase());
    }

    if (filtered.length === 0) {
        container.innerHTML = '<p class="status-msg">Tidak ada seri komik yang cocok ditemukan.</p>';
        return;
    }

    filtered.forEach(m => {
        const item = document.createElement('div');
        item.className = "manga-card-item";
        item.onclick = () => showMangaDetail(m.id);
        
        // Mengambil nomor chapter terakhir
        const lastCh = (m.chapters && m.chapters.length > 0) ? `Ch. ${m.chapters[m.chapters.length - 1].chapter_number}` : 'No Ch.';

        item.innerHTML = `
            <div class="manga-cover-wrapper">
                <img src="${m.cover}" alt="Manga Cover" onerror="this.src='https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500'">
                <span class="manga-type-badge ${m.type ? m.type.toLowerCase() : ''}">${m.type || 'Manga'}</span>
                <span class="manga-latest-ch-badge">${lastCh}</span>
            </div>
            <div class="manga-meta-title-box">
                <h4>${m.title}</h4>
                <p>${m.status || 'Ongoing'}</p>
            </div>
        `;
        container.appendChild(item);
    });
}

function filterMangaByNav(type, element) {
    currentNavMangaType = type;
    document.querySelectorAll('.category-nav .nav-item').forEach(el => el.classList.remove('active'));
    if (element) element.classList.add('active');
    else document.getElementById('nav-all').classList.add('active');
    renderMangaCatalog();
}

function executeCombinedMangaFilter() {
    const sortVal = document.getElementById('filter-manga-sort').value;
    const genreVal = document.getElementById('filter-manga-genre').value;
    const statusVal = document.getElementById('filter-manga-status').value;

    let records = [...allMangaRecords];

    if (genreVal !== 'all') {
        records = records.filter(m => m.genres && m.genres.includes(genreVal));
    }
    if (statusVal !== 'all') {
        records = records.filter(m => m.status === statusVal);
    }
    if (sortVal === 'title') {
        records.sort((a, b) => a.title.localeCompare(b.title));
    } else {
        // Sort chapter terbaru / update ID terbaru
        records.sort((a, b) => b.id - a.id);
    }

    renderMangaCatalog(records);
}

// --- SCREEN DETAIL KOMIK ---
function showMangaDetail(id) {
    const manga = allMangaRecords.find(m => m.id === String(id) || m.id === Number(id));
    if (!manga) return;
    
    currentSelectedManga = manga;
    
    document.getElementById('detail-manga-cover').src = manga.cover;
    document.getElementById('detail-manga-title').innerText = manga.title;
    document.getElementById('detail-manga-status').innerText = manga.status || "Ongoing";
    document.getElementById('detail-manga-synopsis').innerText = manga.synopsis || "Tidak ada sinopsis.";
    
    const genreContainer = document.getElementById('detail-manga-genres');
    genreContainer.innerHTML = "";
    if (manga.genres) {
        manga.genres.forEach(g => {
            genreContainer.innerHTML += `<span class="genre-pill">${g}</span>`;
        });
    }

    // Render List Chapter
    const chContainer = document.getElementById('manga-chapters-container');
    chContainer.innerHTML = "";
    
    if (!manga.chapters || manga.chapters.length === 0) {
        chContainer.innerHTML = '<p class="status-msg">Belum ada chapter dirilis.</p>';
    } else {
        // Urutkan List Bab dari nomor terbesar ke terkecil
        const sortedCh = [...manga.chapters].sort((a, b) => parseFloat(b.chapter_number) - parseFloat(a.chapter_number));
        sortedCh.forEach(ch => {
            const row = document.createElement('div');
            row.className = "chapter-item-row";
            row.onclick = () => openChapterReader(ch);
            row.innerHTML = `
                <span class="ch-name"><i class="fa-regular fa-file-lines"></i> Chapter ${ch.chapter_number}</span>
                <span class="ch-action-icon">BACA <i class="fa-solid fa-chevron-right"></i></span>
            `;
            chContainer.appendChild(row);
        });
    }

    navigateToScreen('detail');
}

// --- COOMICS READER LOGIC ---
function openChapterReader(chapter) {
    currentSelectedChapter = chapter;
    currentMangaPageIdx = 0;
    
    navigateToScreen('reader');
    renderReaderPages();
}

function switchReaderMode(mode) {
    currentReaderMode = mode;
    document.getElementById('manga-nav-buttons').style.display = mode === 'manga' ? 'flex' : 'none';
    renderReaderPages();
}

function renderReaderPages() {
    const container = document.getElementById('reader-container-img');
    container.innerHTML = "";
    
    if (!currentSelectedChapter || !currentSelectedChapter.pages || currentSelectedChapter.pages.length === 0) {
        container.innerHTML = '<p class="status-msg">Tidak ada gambar di dalam bab ini.</p>';
        return;
    }

    if (currentReaderMode === "webtoon") {
        // Mode Scroll Kebawah Sekaligus
        currentSelectedChapter.pages.forEach(pUrl => {
            const img = document.createElement('img');
            img.src = pUrl;
            img.loading = "lazy";
            img.className = "reader-img-scroll";
            container.appendChild(img);
        });
    } else {
        // Mode Buku Per Halaman
        const singleImg = document.createElement('img');
        singleImg.src = currentSelectedChapter.pages[currentMangaPageIdx];
        singleImg.className = "reader-img-single";
        container.appendChild(singleImg);

        document.getElementById('manga-page-indicator').innerText = `${currentMangaPageIdx + 1} / ${currentSelectedChapter.pages.length}`;
    }
}

function prevMangaPage() {
    if (currentMangaPageIdx > 0) {
        currentMangaPageIdx--;
        renderReaderPages();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function nextMangaPage() {
    if (currentSelectedChapter && currentMangaPageIdx < currentSelectedChapter.pages.length - 1) {
        currentMangaPageIdx++;
        renderReaderPages();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function readFirstChapter() {
    if (currentSelectedManga && currentSelectedManga.chapters && currentSelectedManga.chapters.length > 0) {
        // Cari bab terkecil nomornya
        const firstCh = [...currentSelectedManga.chapters].sort((a, b) => parseFloat(a.chapter_number) - parseFloat(b.chapter_number))[0];
        openChapterReader(firstCh);
    } else {
        alert("Tidak ada bab untuk dibaca saat ini.");
    }
}

// ==========================================
// 7. UTILITY: IMGBB API IMAGE HOSTING UPLOADER
// ==========================================
async function uploadToImgBB(fileObj) {
    const formData = new FormData();
    formData.append("image", fileObj);
    
    const res = await fetch(`https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`, {
        method: "POST",
        body: formData
    });
    
    if (!res.ok) throw new Error("Gagal mengunggah gambar ke server ImgBB.");
    const data = await res.json();
    return data.data.url;
}

// ==========================================
// 8. EDITOR MODULE: MANAGEMENT MANGA/KOMIK
// ==========================================

function openMangaCreateModal() {
    document.getElementById('manga-create-modal').style.display = "flex";
    document.getElementById('new-manga-progress').innerText = "";
}

function closeMangaCreateModal() {
    document.getElementById('manga-create-modal').style.display = "none";
}

async function saveNewManga() {
    const title = document.getElementById('new-m-title').value.trim();
    const synopsis = document.getElementById('new-m-synopsis').value.trim();
    const type = document.getElementById('new-m-type').value;
    const rawGenres = document.getElementById('new-m-genres').value;
    const coverFile = document.getElementById('new-m-cover-file').files[0];
    const chapterFiles = document.getElementById('new-m-ch-files').files;
    const progressText = document.getElementById('new-manga-progress');

    if (!title || !coverFile || chapterFiles.length === 0) {
        alert("Judul, Cover File, dan File Halaman Bab 1 wajib diisi!");
        return;
    }

    try {
        progressText.style.color = "#3b82f6";
        progressText.innerText = "Mengunggah gambar cover ke ImgBB...";
        const coverUrl = await uploadToImgBB(coverFile);

        progressText.innerText = `Mengunggah 0/${chapterFiles.length} halaman bab...`;
        const pagesUrls = [];
        
        // Urutkan file berdasarkan abjad/nama file
        const sortedFiles = Array.from(chapterFiles).sort((a,b) => a.name.localeCompare(b.name, undefined, {numeric: true, sensitivity: 'base'}));
        
        for (let i = 0; i < sortedFiles.length; i++) {
            progressText.innerText = `Mengunggah ${i + 1}/${sortedFiles.length} halaman bab...`;
            const pUrl = await uploadToImgBB(sortedFiles[i]);
            pagesUrls.push(pUrl);
        }

        const genresArray = rawGenres.split(',').map(g => g.trim()).filter(g => g !== "");

        const newMangaObj = {
            id: (Date.now()).toString(),
            title,
            status: "Ongoing",
            type,
            genres: genresArray,
            synopsis,
            cover: coverUrl,
            chapters: [
                {
                    chapter_number: "1",
                    pages: pagesUrls
                }
            ]
        };

        progressText.innerText = "Menyinkronkan data katalog baru ke GitHub...";
        const finalMangaList = [newMangaObj, ...allMangaRecords];
        
        const success = await syncDatabaseToGitHub('manga', finalMangaList, mangaFileSha);
        if (success) {
            progressText.style.color = "#10b981";
            progressText.innerText = "Komik Baru Berhasil Diterbitkan!";
            setTimeout(() => {
                closeMangaCreateModal();
                loadMangaDatabase();
            }, 1200);
        }
    } catch (err) {
        console.error(err);
        progressText.style.color = "#ef4444";
        progressText.innerText = `Error: ${err.message}`;
    }
}

// --- MODAL EDIT & SUNTING KOMIK ---
function openMangaEditModal() {
    if (!currentSelectedManga) return;
    document.getElementById('manga-edit-modal').style.display = "flex";
    document.getElementById('manga-progress-text').innerText = "";
    switchMangaModalTab('info');

    // Load Metadata
    document.getElementById('edit-m-title').value = currentSelectedManga.title;
    document.getElementById('edit-m-type').value = currentSelectedManga.type || "Manga";
    document.getElementById('edit-m-status').value = currentSelectedManga.status || "Ongoing";
    document.getElementById('edit-m-cover').value = currentSelectedManga.cover || "";
    document.getElementById('edit-m-synopsis').value = currentSelectedManga.synopsis || "";

    // Load Dropdown list bab
    const dropdown = document.getElementById('edit-m-chapter-select');
    dropdown.innerHTML = '<option value="">-- Pilih Bab Untuk Diedit Halamannya --</option>';
    if (currentSelectedManga.chapters) {
        currentSelectedManga.chapters.forEach((ch, index) => {
            dropdown.innerHTML += `<option value="${index}">Chapter ${ch.chapter_number}</option>`;
        });
    }
    document.getElementById('m-pages-editor-box').style.display = "none";
}

function closeMangaEditModal() {
    document.getElementById('manga-edit-modal').style.display = "none";
}

function switchMangaModalTab(tab) {
    document.getElementById('m-tab-info').classList.toggle('active', tab === 'info');
    document.getElementById('m-tab-upload').classList.toggle('active', tab === 'upload');
    document.getElementById('m-content-info').style.display = tab === 'info' ? 'block' : 'none';
    document.getElementById('m-content-upload').style.display = tab === 'upload' ? 'block' : 'none';
}

function loadChapterPagesToEditor(chIndex) {
    const box = document.getElementById('m-pages-editor-box');
    const container = document.getElementById('m-pages-list');
    container.innerHTML = "";

    if (chIndex === "") {
        box.style.display = "none";
        return;
    }

    box.style.display = "block";
    const ch = currentSelectedManga.chapters[chIndex];
    if (ch && ch.pages) {
        ch.pages.forEach((pUrl) => {
            createMangaPageRowElement(pUrl);
        });
    }
}

function createMangaPageRowElement(urlVal = "") {
    const container = document.getElementById('m-pages-list');
    const div = document.createElement('div');
    div.className = "page-url-row";
    div.style.cssText = "display:flex; gap:5px; margin-bottom:5px;";
    div.innerHTML = `
        <input type="text" class="manga-page-url-input" value="${urlVal}" style="flex:1; background:#1e1e24; border:1px solid #333; color:#fff; padding:6px; border-radius:4px;">
        <button type="button" onclick="this.parentElement.remove()" style="background:#ef4444; color:#white; border:none; border-radius:4px; padding:0 10px; cursor:pointer;">✕</button>
    `;
    container.appendChild(div);
}

function addNewMangaPageRow() {
    createMangaPageRowElement("");
}

// Menunggah Halaman Bab Baru ke Seri Eksis
async function uploadNewChapter() {
    const chNum = document.getElementById('m-new-ch-num').value.trim();
    const files = document.getElementById('m-new-ch-files').files;
    const progressText = document.getElementById('manga-progress-text');

    if (!chNum || files.length === 0) {
        alert("Isi nomor chapter baru dan pilih berkas gambar halaman!");
        return;
    }

    try {
        progressText.style.color = "#3b82f6";
        progressText.innerText = `Memproses & mengunggah 0/${files.length} halaman baru ke ImgBB...`;
        
        const sortedFiles = Array.from(files).sort((a,b) => a.name.localeCompare(b.name, undefined, {numeric: true, sensitivity: 'base'}));
        const uploadedUrls = [];

        for (let i = 0; i < sortedFiles.length; i++) {
            progressText.innerText = `Mengunggah halaman ${i + 1}/${sortedFiles.length}...`;
            const url = await uploadToImgBB(sortedFiles[i]);
            uploadedUrls.push(url);
        }

        // Susun struktur bab baru
        const newChapterObj = { chapter_number: chNum, pages: uploadedUrls };
        
        let targetMangaChapters = currentSelectedManga.chapters ? [...currentSelectedManga.chapters] : [];
        targetMangaChapters.push(newChapterObj);

        // Perbarui list manga global
        const updatedMangaList = allMangaRecords.map(m => {
            if (m.id === currentSelectedManga.id) {
                return { ...m, chapters: targetMangaChapters };
            }
            return m;
        });

        progressText.innerText = "Mengirim data bab baru ke repositori GitHub...";
        const success = await syncDatabaseToGitHub('manga', updatedMangaList, mangaFileSha);
        if (success) {
            progressText.style.color = "#10b981";
            progressText.innerText = `Sukses! Chapter ${chNum} berhasil ditambahkan.`;
            setTimeout(() => {
                closeMangaEditModal();
                showMangaDetail(currentSelectedManga.id);
            }, 1200);
        }
    } catch (err) {
        console.error(err);
        progressText.style.color = "#ef4444";
        progressText.innerText = `Gagal upload bab: ${err.message}`;
    }
}

// Menyimpan Perubahan Metadata Ataupun Susunan Link Gambar Bab yang Diedit
async function saveMangaChanges() {
    const title = document.getElementById('edit-m-title').value.trim();
    const type = document.getElementById('edit-m-type').value;
    const status = document.getElementById('edit-m-status').value;
    const cover = document.getElementById('edit-m-cover').value.trim();
    const synopsis = document.getElementById('edit-m-synopsis').value.trim();
    const chIndex = document.getElementById('edit-m-chapter-select').value;

    if (!title) {
        alert("Judul komik tidak boleh kosong!");
        return;
    }

    let updatedChapters = currentSelectedManga.chapters ? [...currentSelectedManga.chapters] : [];

    // Jika user sedang memilih bab tertentu untuk disunting susunan URL gambarnya
    if (chIndex !== "") {
        const pageInputs = document.querySelectorAll('.manga-page-url-input');
        const newPagesArray = [];
        pageInputs.forEach(input => {
            if (input.value.trim()) newPagesArray.push(input.value.trim());
        });
        updatedChapters[chIndex].pages = newPagesArray;
    }

    const updatedMangaList = allMangaRecords.map(m => {
        if (m.id === currentSelectedManga.id) {
            return { ...m, title, type, status, cover, synopsis, chapters: updatedChapters };
        }
        return m;
    });

    const success = await syncDatabaseToGitHub('manga', updatedMangaList, mangaFileSha);
    if (success) {
        closeMangaEditModal();
        // Muat ulang detail layar dengan entri data yang baru diperbarui
        const nextTarget = updatedMangaList.find(m => m.id === currentSelectedManga.id);
        if (nextTarget) {
            currentSelectedManga = nextTarget;
            showMangaDetail(nextTarget.id);
        }
    }
}

async function deleteManga() {
    if (!currentSelectedManga || !confirm(`Apakah Anda yakin ingin menghapus katalog komik "${currentSelectedManga.title}" beserta seluruh bab di dalamnya secara permanen?`)) return;

    const updatedMangaList = allMangaRecords.filter(m => m.id !== currentSelectedManga.id);
    const success = await syncDatabaseToGitHub('manga', updatedMangaList, mangaFileSha);
    if (success) {
        closeMangaEditModal();
        handleBackToCatalog();
        loadMangaDatabase();
    }
}

// ==========================================
// 9. CONFIGURATION: TOKEN SETTINGS MODAL
// ==========================================
function openTokenModal() {
    document.getElementById('token-modal').style.display = 'flex';
    document.getElementById('admin-token-input').value = getAuthToken();
    document.getElementById('token-modal-msg').innerText = '';
}

function closeTokenModal() {
    document.getElementById('token-modal').style.display = 'none';
}

function saveAdminToken() {
    const tokenInput = document.getElementById('admin-token-input').value.trim();
    const msgEl = document.getElementById('token-modal-msg');

    if (!tokenInput) {
        localStorage.removeItem('komikxvideo_github_token');
        msgEl.style.color = '#ef4444';
        msgEl.innerText = "Kunci token dihapus. Dashboard beralih ke Mode Baca Saja.";
    } else {
        localStorage.setItem('komikxvideo_github_token', tokenInput);
        msgEl.style.color = '#10b981';
        msgEl.innerText = "Kunci Admin GitHub disimpan dengan sukses!";
    }

    setTimeout(() => {
        closeTokenModal();
        // Segarkan data dari server menggunakan token otoritas yang baru
        loadVideoDatabase();
        loadMangaDatabase();
    }, 1000);
}
