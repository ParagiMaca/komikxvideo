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

// Configuration ImgBB untuk upload cover/halaman komik baru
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
    
    // Muat kedua database dari GitHub
    loadMangaDatabase();
    loadVideoDatabase();
    
    // Daftarkan event listener untuk deteksi scroll otomatis di mode membaca
    window.addEventListener('scroll', handleReaderScrollDetection);
};

// ==========================================
// 2. BASE64 UTF-8 DECODER & ENCODER HELPERS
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

function encodeStringToBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

// ==========================================
// 3. CORE GITHUB API SYNC & READ ENGINE
// ==========================================
async function loadMangaDatabase() {
    const mangaGrid = document.getElementById('manga-grid');
    if (mangaGrid) mangaGrid.innerHTML = '<div class="status-msg">Memuat data komik dari GitHub...</div>';
    
    const url = `https://api.github.com/repos/${GITHUB_CONFIG.username}/${GITHUB_CONFIG.repo}/contents/${GITHUB_CONFIG.mangaPath}`;
    try {
        const response = await fetch(url, {
            headers: { "Accept": "application/vnd.github.v3+json" }
        });
        
        if (!response.ok) throw new Error("Gagal mengambil file manga_data.json dari repositori.");
        
        const fileData = await response.json();
        mangaFileSha = fileData.sha;
        
        const parsedText = decodeBase64Utf8(fileData.content);
        allMangaRecords = JSON.parse(parsedText);
        
        renderMangaCatalog(allMangaRecords);
    } catch (err) {
        console.error(err);
        if (mangaGrid) mangaGrid.innerHTML = `<div class="status-msg" style="color:#ef4444;">Gagal memuat data komik: ${err.message}</div>`;
    }
}

async function loadVideoDatabase() {
    const videoGrid = document.getElementById('video-grid');
    if (videoGrid) videoGrid.innerHTML = '<div class="status-msg">Memuat direktori video...</div>';
    
    const url = `https://api.github.com/repos/${GITHUB_CONFIG.username}/${GITHUB_CONFIG.repo}/contents/${GITHUB_CONFIG.videoPath}`;
    try {
        const response = await fetch(url, {
            headers: { "Accept": "application/vnd.github.v3+json" }
        });
        
        if (!response.ok) throw new Error("Gagal mengambil file video_data.json dari repositori.");
        
        const fileData = await response.json();
        videoFileSha = fileData.sha;
        
        const parsedText = decodeBase64Utf8(fileData.content);
        allVideoRecords = JSON.parse(parsedText);
        
        renderVideoDirectory(allVideoRecords);
    } catch (err) {
        console.error(err);
        if (videoGrid) videoGrid.innerHTML = `<div class="status-msg" style="color:#ef4444;">Gagal memuat direktori video: ${err.message}</div>`;
    }
}

async function syncDatabaseToGitHub(type, updatedRecords, targetSha) {
    const token = getAuthToken();
    if (!token) {
        alert("Aksi Ditolak! Kunci Admin GitHub belum diatur atau kosong. Silakan masuk ke menu Pengaturan.");
        return false;
    }
    
    const pathFile = type === 'manga' ? GITHUB_CONFIG.mangaPath : GITHUB_CONFIG.videoPath;
    const url = `https://api.github.com/repos/${GITHUB_CONFIG.username}/${GITHUB_CONFIG.repo}/contents/${pathFile}`;
    const stringifiedData = JSON.stringify(updatedRecords, null, 2);
    const base64Content = encodeStringToBase64Utf8(stringifiedData);
    
    const payload = {
        message: `Update ${type} database via ParagiMaca Hub Dashboard`,
        content: base64Content,
        sha: targetSha
    };
    
    try {
        const res = await fetch(url, {
            method: "PUT",
            headers: {
                "Authorization": `token ${token}`,
                "Accept": "application/vnd.github.v3+json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });
        
        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.message || "Gagal melakukan pembaruan ke repositori GitHub.");
        }
        return true;
    } catch (err) {
        console.error(err);
        alert(`Gagal Sinkronisasi Cloud: ${err.message}`);
        return false;
    }
}

// ==========================================
// 4. IMGBB IMAGE UPLOADER SERVICE
// ==========================================
async function uploadImageToImgBB(fileObject) {
    const formData = new FormData();
    formData.append("image", fileObject);
    
    const url = `https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`;
    const res = await fetch(url, { method: "POST", body: formData });
    
    if (!res.ok) throw new Error("Gagal mengunggah berkas gambar ke server ImgBB.");
    const resData = await res.json();
    return resData.data.url;
}

// ==========================================
// 5. NAVIGATION & UI SWITCHERS
// ==========================================
function switchMainTab(tabName) {
    activeMainTab = tabName;
    
    const komikBtn = document.getElementById('tab-komik-btn');
    const videoBtn = document.getElementById('tab-video-btn');
    const komikSection = document.getElementById('komik-tab-section');
    const videoSection = document.getElementById('video-tab-section');
    
    if (tabName === 'komik') {
        komikBtn.classList.add('active');
        videoBtn.classList.remove('active');
        komikSection.classList.add('active');
        videoSection.classList.remove('active');
        document.getElementById('global-add-btn-text').innerText = "Tambah Komik";
    } else {
        videoBtn.classList.add('active');
        komikBtn.classList.remove('active');
        videoSection.classList.add('active');
        komikSection.classList.remove('active');
        document.getElementById('global-add-btn-text').innerText = "Tambah Video";
    }
    
    handleBackToCatalog();
}

function navigateScreen(targetState) {
    currentScreenState = targetState;
    
    // Referensi Halaman Utama/Katalog Kontainer Komik
    document.getElementById('manga-main-catalog-view').style.display = targetState === 'catalog' ? 'block' : 'none';
    document.getElementById('manga-detail-view').style.display = targetState === 'detail' ? 'block' : 'none';
    document.getElementById('manga-reader-view').style.display = targetState === 'reader' ? 'block' : 'none';
    
    // Tampilkan tombol back di header jika tidak di katalog utama
    document.getElementById('back-btn').style.display = targetState === 'catalog' ? 'none' : 'block';
    
    // Floating Control khusus di panel Reader
    document.getElementById('floating-controls').style.display = targetState === 'reader' ? 'flex' : 'none';
    
    if (targetState === 'catalog') {
        // Tampilkan kembali filter panel dan pencahayaan video tab jika sesuai tabnya
        document.getElementById('tab-komik-btn').style.display = 'inline-flex';
        document.getElementById('tab-video-btn').style.display = 'inline-flex';
        document.querySelector('.main-tabs').style.display = 'flex';
        document.getElementById('master-add-btn').style.display = 'inline-flex';
    } else {
        // Sembunyikan switcher tab utama saat masuk ke halaman detail / membaca komik
        document.querySelector('.main-tabs').style.display = 'none';
        document.getElementById('master-add-btn').style.display = 'none';
    }
}

function handleBackAction() {
    if (currentScreenState === 'reader') {
        navigateScreen('detail');
        window.scrollTo({ top: 0 });
    } else if (currentScreenState === 'detail') {
        handleBackToCatalog();
    }
}

function handleBackToCatalog() {
    navigateScreen('catalog');
    window.scrollTo({ top: 0 });
}

// ==========================================
// 6. MODULE: KATALOG KOMIK RENDER & FILTERS
// ==========================================
function renderMangaCatalog(records) {
    const container = document.getElementById('manga-grid');
    if (!container) return;
    container.innerHTML = "";
    
    let filtered = records;
    if (currentNavMangaType !== 'all') {
        filtered = records.filter(m => m.type.toLowerCase() === currentNavMangaType.toLowerCase());
    }
    
    // Filter Berdasarkan Pilihan Dropdown Status / Genre Komik
    const statusFilter = document.getElementById('filter-manga-status').value;
    const genreFilter = document.getElementById('filter-manga-genre').value;
    
    if (statusFilter !== 'all') {
        filtered = filtered.filter(m => m.status.toLowerCase() === statusFilter.toLowerCase());
    }
    if (genreFilter !== 'all') {
        filtered = filtered.filter(m => m.genres && m.genres.some(g => g.toLowerCase() === genreFilter.toLowerCase()));
    }
    
    if (filtered.length === 0) {
        container.innerHTML = '<div class="status-msg">Tidak ada koleksi komik yang cocok dengan filter.</div>';
        return;
    }
    
    filtered.forEach(manga => {
        const latestCh = manga.chapters && manga.chapters.length > 0 ? `Ch. ${manga.chapters[manga.chapters.length - 1].chapter_number}` : 'N/A';
        const typeClass = manga.type ? manga.type.toLowerCase() : 'manga';
        
        const card = document.createElement('div');
        card.className = "manga-card-item";
        card.onclick = () => openMangaDetail(manga.id);
        card.innerHTML = `
            <div class="manga-cover-wrapper">
                <img src="${manga.cover || 'https://via.placeholder.com/150x200?text=No+Cover'}" alt="${manga.title}">
                <span class="manga-type-badge ${typeClass}">${manga.type || 'Manga'}</span>
                <span class="manga-latest-ch-badge">${latestCh}</span>
            </div>
            <div class="manga-meta-title-box">
                <h4>${manga.title}</h4>
                <p>${manga.status || 'Ongoing'}</p>
            </div>
        `;
        container.appendChild(card);
    });
}

function filterMangaByNav(type, element) {
    currentNavMangaType = type;
    document.querySelectorAll('.category-nav .nav-item').forEach(item => item.classList.remove('active'));
    if (element) element.classList.add('active');
    renderMangaCatalog(allMangaRecords);
}

function triggerMangaAdvancedFilters() {
    renderMangaCatalog(allMangaRecords);
}

// ==========================================
// 7. KOMIK DETAIL & READER VIEW GENERATOR
// ==========================================
function openMangaDetail(id) {
    const manga = allMangaRecords.find(m => m.id == id);
    if (!manga) return;
    currentSelectedManga = manga;
    
    navigateScreen('detail');
    
    document.getElementById('detail-cover').src = manga.cover || '';
    document.getElementById('detail-title').innerText = manga.title || 'Judul Tidak Tersedia';
    document.getElementById('detail-type-status').innerHTML = `Tipe: <b>${manga.type}</b> | Status: <span class="status-badge">${manga.status}</span>`;
    
    // Render Genre Pills
    const genreBox = document.getElementById('detail-genres-box');
    genreBox.innerHTML = "";
    if (manga.genres && manga.genres.length > 0) {
        manga.genres.forEach(g => {
            const pill = document.createElement('span');
            pill.className = "genre-pill";
            pill.innerText = g;
            genreBox.appendChild(pill);
        });
    }
    
    document.getElementById('detail-synopsis-text').innerText = manga.synopsis || 'Tidak ada sinopsis.';
    
    // Render Baris Urutan List Chapter (Urutan Terbaru Di Atas)
    const chListContainer = document.getElementById('chapter-list-container');
    chListContainer.innerHTML = "";
    
    if (manga.chapters && manga.chapters.length > 0) {
        const reversedChapters = [...manga.chapters].reverse();
        reversedChapters.forEach(ch => {
            const row = document.createElement('div');
            row.className = "chapter-item-row";
            row.onclick = () => startReadingManga(ch.chapter_number);
            row.innerHTML = `
                <span class="ch-name">Chapter ${ch.chapter_number}</span>
                <span class="ch-action-icon">BACA <i class="fa-solid fa-chevron-right"></i></span>
            `;
            chListContainer.appendChild(row);
        });
    } else {
        chListContainer.innerHTML = '<div style="color:#71717a; font-size:0.85rem; padding:10px;">Belum ada chapter tersedia untuk komik ini.</div>';
    }
}

function startReadingManga(chapterNum) {
    const ch = currentSelectedManga.chapters.find(c => c.chapter_number == chapterNum);
    if (!ch) return;
    currentSelectedChapter = ch;
    currentMangaPageIdx = 0;
    
    navigateScreen('reader');
    buildReaderEngine();
}

function switchReaderMode(mode) {
    currentReaderMode = mode;
    buildReaderEngine();
}

function buildReaderEngine() {
    const container = document.getElementById('reader-image-render-block');
    const navPanel = document.getElementById('reader-page-nav-panel');
    const chSelector = document.getElementById('reader-chapter-dropdown-select');
    
    container.innerHTML = "";
    
    // Sinkronisasi data dropdown list chapter di area reader
    chSelector.innerHTML = "";
    currentSelectedManga.chapters.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.chapter_number;
        opt.innerText = `Chapter ${c.chapter_number}`;
        opt.selected = c.chapter_number == currentSelectedChapter.chapter_number;
        chSelector.appendChild(opt);
    });
    
    if (currentReaderMode === 'webtoon') {
        navPanel.style.display = 'none';
        currentSelectedChapter.pages.forEach(pUrl => {
            const img = document.createElement('img');
            img.className = "reader-img-scroll";
            img.src = pUrl;
            img.loading = "lazy";
            container.appendChild(img);
        });
    } else {
        // Mode Per-Halaman (Manga Tradisional)
        navPanel.style.display = 'flex';
        document.getElementById('reader-page-indicator-txt').innerText = `${currentMangaPageIdx + 1} / ${currentSelectedChapter.pages.length}`;
        
        const img = document.createElement('img');
        img.className = "reader-img-single";
        img.src = currentSelectedChapter.pages[currentMangaPageIdx];
        container.appendChild(img);
    }
}

function handleReaderChapterDropdownChange(targetChNum) {
    startReadingManga(targetChNum);
}

function changeMangaPage(direction) {
    if (currentReaderMode !== 'manga') return;
    
    if (direction === 'next') {
        if (currentMangaPageIdx < currentSelectedChapter.pages.length - 1) {
            currentMangaPageIdx++;
            buildReaderEngine();
            window.scrollTo({ top: 0 });
        } else {
            alert("Ini adalah halaman terakhir dari Chapter ini.");
        }
    } else {
        if (currentMangaPageIdx > 0) {
            currentMangaPageIdx--;
            buildReaderEngine();
            window.scrollTo({ top: 0 });
        }
    }
}

function handleReaderScrollDetection() {
    if (currentScreenState !== 'reader') return;
}

// ==========================================
// 8. MODULE: DIREKTORI VIDEO HUB
// ==========================================
function renderVideoDirectory(records) {
    const container = document.getElementById('video-grid');
    if (!container) return;
    container.innerHTML = "";
    
    const searchVal = document.getElementById('video-search-input').value.toLowerCase();
    const sortVal = document.getElementById('video-sort-select').value;
    
    let filtered = records.filter(v => v.title.toLowerCase().includes(searchVal) || (v.tag && v.tag.toLowerCase().includes(searchVal)));
    
    if (sortVal === 'az') {
        filtered.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortVal === 'za') {
        filtered.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortVal === 'latest') {
        filtered.sort((a, b) => b.id.localeCompare(a.id));
    }
    
    if (filtered.length === 0) {
        container.innerHTML = '<div class="status-msg">Tidak ada direktori video yang ditemukan.</div>';
        return;
    }
    
    filtered.forEach(vid => {
        const card = document.createElement('div');
        card.className = "video-card";
        
        // Buat item daftar links rujukan video streaming/unduhan
        let linksHtml = "";
        if (vid.links && vid.links.length > 0) {
            vid.links.forEach(linkObj => {
                linksHtml += `
                    <a href="${linkObj.url}" target="_blank" class="video-action-link-btn">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i> ${linkObj.label || 'Tonton'}
                    </a>
                `;
            });
        } else if (vid.url) {
            linksHtml += `<a href="${vid.url}" target="_blank" class="video-action-link-btn"><i class="fa-solid fa-play"></i> Streaming</a>`;
        }
        
        card.innerHTML = `
            <div class="thumb-container">
                <img src="${vid.thumbnail || 'https://via.placeholder.com/320x180?text=No+Thumbnail'}" alt="${vid.title}">
                ${vid.tag ? `<span class="video-tag-badge">${vid.tag}</span>` : ''}
                <div class="card-edit-btn" onclick="openVideoEditModal('${vid.id}')" title="Modifikasi Data Video">
                    <i class="fa-solid fa-pen-to-square"></i>
                </div>
            </div>
            <div class="video-info-box">
                <h4 class="video-title">${vid.title}</h4>
                <div class="video-links-wrapper">${linksHtml}</div>
            </div>
        `;
        container.appendChild(card);
    });
}

function searchVideoTrigger() { renderVideoDirectory(allVideoRecords); }
function sortVideoTrigger() { renderVideoDirectory(allVideoRecords); }

// ==========================================
// 9. SYSTEM FORM ROUTINES: SUBMIT MANGA BARU
// ==========================================
function openGlobalAddModal() {
    if (activeMainTab === 'komik') {
        document.getElementById('create-manga-modal').style.display = 'flex';
        document.getElementById('new-m-progress').innerText = "";
    } else {
        openVideoCreateModal();
    }
}

function closeMangaCreateModal() { document.getElementById('create-manga-modal').style.display = 'none'; }

async function saveNewManga() {
    const title = document.getElementById('new-m-title').value.trim();
    const status = document.getElementById('new-m-status').value;
    const type = document.getElementById('new-m-type').value;
    const genresInput = document.getElementById('new-m-genres').value.trim();
    const coverFile = document.getElementById('new-m-cover-file').files[0];
    const chFiles = document.getElementById('new-m-ch-files').files;
    const progressEl = document.getElementById('new-m-progress');
    
    if (!title) { alert("Judul komik wajib diisi!"); return; }
    if (!coverFile) { alert("Cover file komik wajib diunggah!"); return; }
    if (chFiles.length === 0) { alert("File halaman gambar untuk Chapter 01 wajib dilampirkan!"); return; }
    
    try {
        document.getElementById('new-m-save-btn').disabled = true;
        
        progressEl.innerText = "Mengunggah cover komik ke ImgBB...";
        const coverUrl = await uploadImageToImgBB(coverFile);
        
        progressEl.innerText = `Mengunggah halaman gambar chapter (0/${chFiles.length})...`;
        const pagesUrls = [];
        for (let i = 0; i < chFiles.length; i++) {
            progressEl.innerText = `Mengunggah halaman gambar chapter (${i + 1}/${chFiles.length})...`;
            const url = await uploadImageToImgBB(chFiles[i]);
            pagesUrls.push(url);
        }
        
        const newMangaObj = {
            id: String(Date.now()),
            title: title,
            status: status,
            type: type,
            genres: genresInput ? genresInput.split(',').map(g => g.trim()) : [],
            synopsis: "",
            cover: coverUrl,
            chapters: [
                {
                    chapter_number: "1",
                    pages: pagesUrls
                }
            ]
        };
        
        progressEl.innerText = "Menyinkronkan data komik baru ke GitHub...";
        const updatedList = [...allMangaRecords, newMangaObj];
        const success = await syncDatabaseToGitHub('manga', updatedList, mangaFileSha);
        
        if (success) {
            alert("Komik baru berhasil diterbitkan!");
            closeMangaCreateModal();
            // Reset form input
            document.getElementById('new-m-title').value = "";
            document.getElementById('new-m-genres').value = "";
            document.getElementById('new-m-cover-file').value = "";
            document.getElementById('new-m-ch-files').value = "";
            
            // Muat ulang katalog
            loadMangaDatabase();
        }
    } catch (err) {
        console.error(err);
        alert(`Gagal menerbitkan komik baru: ${err.message}`);
    } finally {
        document.getElementById('new-m-save-btn').disabled = false;
    }
}

// ==========================================
// 10. SYSTEM MODAL: MANAGEMENT EDIT KOMIK
// ==========================================
function openMangaEditModal() {
    if (!currentSelectedManga) return;
    document.getElementById('edit-manga-modal').style.display = 'flex';
    switchMangaEditTab('info');
    
    // Set Nilai Elemen Form Edit
    document.getElementById('edit-m-title').value = currentSelectedManga.title || "";
    document.getElementById('edit-m-status').value = currentSelectedManga.status || "Ongoing";
    document.getElementById('edit-m-type').value = currentSelectedManga.type || "Manga";
    document.getElementById('edit-m-genres').value = currentSelectedManga.genres ? currentSelectedManga.genres.join(', ') : "";
    document.getElementById('edit-m-synopsis').value = currentSelectedManga.synopsis || "";
    
    // Kosongkan form tambahan chapter baru
    document.getElementById('edit-m-new-ch-num').value = "";
    document.getElementById('edit-m-new-ch-files').value = "";
    document.getElementById('edit-manga-progress').innerText = "";
}

function closeMangaEditModal() { document.getElementById('edit-manga-modal').style.display = 'none'; }

function switchMangaEditTab(tabType) {
    document.querySelectorAll('.modal-tabs-alt .m-tab').forEach(t => t.classList.remove('active'));
    document.getElementById(`m-tab-${tabType}`).classList.add('active');
    
    document.getElementById('m-edit-info-block').style.display = tabType === 'info' ? 'block' : 'none';
    document.getElementById('m-edit-chapters-block').style.display = tabType === 'chapters' ? 'block' : 'none';
}

async function saveMangaChanges() {
    const title = document.getElementById('edit-m-title').value.trim();
    if (!title) { alert("Judul komik tidak boleh kosong!"); return; }
    
    currentSelectedManga.title = title;
    currentSelectedManga.status = document.getElementById('edit-m-status').value;
    currentSelectedManga.type = document.getElementById('edit-m-type').value;
    const genresInput = document.getElementById('edit-m-genres').value.trim();
    currentSelectedManga.genres = genresInput ? genresInput.split(',').map(g => g.trim()) : [];
    currentSelectedManga.synopsis = document.getElementById('edit-m-synopsis').value.trim();
    
    const progressEl = document.getElementById('edit-manga-progress');
    progressEl.innerText = "Memperbarui info komik di GitHub Cloud...";
    
    const updatedList = allMangaRecords.map(m => m.id === currentSelectedManga.id ? currentSelectedManga : m);
    const success = await syncDatabaseToGitHub('manga', updatedList, mangaFileSha);
    
    if (success) {
        alert("Informasi komik berhasil diperbarui!");
        closeMangaEditModal();
        openMangaDetail(currentSelectedManga.id);
        loadMangaDatabase();
    }
}

async function addNewChapterSubmit() {
    const chNum = document.getElementById('edit-m-new-ch-num').value.trim();
    const chFiles = document.getElementById('edit-m-new-ch-files').files;
    const progressEl = document.getElementById('edit-manga-progress');
    
    if (!chNum) { alert("Nomor Chapter baru wajib diisi!"); return; }
    if (chFiles.length === 0) { alert("Pilih minimal satu file gambar untuk isi chapter!"); return; }
    
    // Periksa validasi apakah nomor chapter duplikat
    const isExist = currentSelectedManga.chapters && currentSelectedManga.chapters.some(c => c.chapter_number == chNum);
    if (isExist) { alert(`Chapter ${chNum} sudah ada dalam basis data komik ini!`); return; }
    
    try {
        progressEl.innerText = `Mengunggah halaman gambar chapter baru (0/${chFiles.length})...`;
        const pagesUrls = [];
        for (let i = 0; i < chFiles.length; i++) {
            progressEl.innerText = `Mengunggah halaman gambar chapter baru (${i + 1}/${chFiles.length})...`;
            const url = await uploadImageToImgBB(chFiles[i]);
            pagesUrls.push(url);
        }
        
        const newChObj = { chapter_number: chNum, pages: pagesUrls };
        if (!currentSelectedManga.chapters) currentSelectedManga.chapters = [];
        currentSelectedManga.chapters.push(newChObj);
        
        progressEl.innerText = "Mengunggah daftar chapter baru ke repositori GitHub...";
        const updatedList = allMangaRecords.map(m => m.id === currentSelectedManga.id ? currentSelectedManga : m);
        const success = await syncDatabaseToGitHub('manga', updatedList, mangaFileSha);
        
        if (success) {
            alert(`Chapter ${chNum} berhasil ditambahkan!`);
            document.getElementById('edit-m-new-ch-num').value = "";
            document.getElementById('edit-m-new-ch-files').value = "";
            closeMangaEditModal();
            openMangaDetail(currentSelectedManga.id);
            loadMangaDatabase();
        }
    } catch (err) {
        console.error(err);
        alert(`Gagal menambahkan chapter baru: ${err.message}`);
    }
}

async function deleteMangaItem() {
    if (!confirm(`Apakah Anda yakin ingin MENGHAPUS TOTAL komik "${currentSelectedManga.title}" beserta seluruh chapternya secara permanen dari server Cloud?`)) return;
    
    const updatedMangaList = allMangaRecords.filter(m => m.id !== currentSelectedManga.id);
    const success = await syncDatabaseToGitHub('manga', updatedMangaList, mangaFileSha);
    if (success) {
        alert("Komik berhasil dihapus dari database cloud.");
        closeMangaEditModal();
        handleBackToCatalog();
        loadMangaDatabase();
    }
}

// ==========================================
// 11. MODULE: DIALOG & OPERASI DATA VIDEO
// ==========================================
let currentSelectedVideoId = null;

function openVideoCreateModal() {
    currentSelectedVideoId = null;
    document.getElementById('video-modal-title').innerText = "Tambah Direktori Video Baru";
    document.getElementById('video-form-modal').style.display = 'flex';
    
    // Reset Seluruh Kolom Form Input Video
    document.getElementById('vid-title').value = "";
    document.getElementById('vid-tag').value = "";
    document.getElementById('vid-thumb-url').value = "";
    document.getElementById('vid-thumb-file').value = "";
    document.getElementById('vid-links-container').innerHTML = "";
    document.getElementById('video-modal-error').style.display = 'none';
    document.getElementById('video-delete-btn').style.display = 'none';
    
    switchVideoThumbTab('url');
    addVideoLinkInputField("", ""); // Tambah satu baris tautan default
}

function openVideoEditModal(id) {
    const video = allVideoRecords.find(v => v.id == id);
    if (!video) return;
    currentSelectedVideoId = id;
    
    document.getElementById('video-modal-title').innerText = "Ubah Data Direktori Video";
    document.getElementById('video-form-modal').style.display = 'flex';
    document.getElementById('video-delete-btn').style.display = 'block';
    document.getElementById('video-modal-error').style.display = 'none';
    
    // Set Isi Kolom Form Berdasarkan Data Terpilih
    document.getElementById('vid-title').value = video.title || "";
    document.getElementById('vid-tag').value = video.tag || "";
    document.getElementById('vid-thumb-url').value = video.thumbnail || "";
    document.getElementById('vid-thumb-file').value = "";
    
    const linksContainer = document.getElementById('vid-links-container');
    linksContainer.innerHTML = "";
    
    if (video.links && video.links.length > 0) {
        video.links.forEach(l => addVideoLinkInputField(l.label, l.url));
    } else if (video.url) {
        addVideoLinkInputField("Streaming", video.url);
    } else {
        addVideoLinkInputField("", "");
    }
    
    switchVideoThumbTab('url');
}

function closeVideoFormModal() { document.getElementById('video-form-modal').style.display = 'none'; }

function switchVideoThumbTab(type) {
    document.querySelectorAll('.v-thumb-tabs .v-tab').forEach(t => t.classList.remove('active'));
    document.getElementById(`v-tab-${type}`).classList.add('active');
    
    document.getElementById('v-thumb-url-group').style.display = type === 'url' ? 'block' : 'none';
    document.getElementById('v-thumb-file-group').style.display = type === 'file' ? 'block' : 'none';
    selectedThumbnailType = type;
}

function addVideoLinkInputField(label = "", url = "") {
    const container = document.getElementById('vid-links-container');
    const row = document.createElement('div');
    row.className = "link-input-row";
    row.innerHTML = `
        <input type="text" class="link-label-input" placeholder="Label (ex: Server 1)" value="${label}">
        <input type="url" class="link-url-input" placeholder="URL Tautan / Embed Video" value="${url}" style="flex:1;">
        <button type="button" class="remove-link-row-btn" onclick="this.parentElement.remove()">X</button>
    `;
    container.appendChild(row);
}

async function saveVideoFormSubmit() {
    const title = document.getElementById('vid-title').value.trim();
    const tag = document.getElementById('vid-tag').value.trim();
    const thumbUrlInput = document.getElementById('vid-thumb-url').value.trim();
    const thumbFile = document.getElementById('vid-thumb-file').files[0];
    const errBanner = document.getElementById('video-modal-error');
    
    if (!title) {
        errBanner.innerText = "Judul video wajib diisi!";
        errBanner.style.display = 'block';
        return;
    }
    
    errBanner.style.display = 'none';
    let finalThumbnail = thumbUrlInput;
    
    try {
        // Jika admin mengunggah thumbnail lokal berupa file
        if (selectedThumbnailType === 'file' && thumbFile) {
            finalThumbnail = await uploadImageToImgBB(thumbFile);
        }
        
        // Ekstrak baris link dinamis dari form modal
        const linksData = [];
        const rows = document.querySelectorAll('#vid-links-container .link-input-row');
        rows.forEach(row => {
            const lbl = row.querySelector('.link-label-input').value.trim();
            const u = row.querySelector('.link-url-input').value.trim();
            if (u) linksData.push({ label: lbl || "Tonton", url: u });
        });
        
        let updatedVideoList;
        if (currentSelectedVideoId === null) {
            // Skenario Insert Data Video Baru
            const newVid = {
                id: String(Date.now()),
                title: title,
                tag: tag,
                thumbnail: finalThumbnail,
                links: linksData
            };
            updatedVideoList = [...allVideoRecords, newVid];
        } else {
            // Skenario Edit Data Video Lama
            updatedVideoList = allVideoRecords.map(v => {
                if (v.id == currentSelectedVideoId) {
                    return { ...v, title: title, tag: tag, thumbnail: finalThumbnail, links: linksData };
                }
                return v;
            });
        }
        
        const success = await syncDatabaseToGitHub('video', updatedVideoList, videoFileSha);
        if (success) {
            alert("Data direktori video berhasil disinkronkan ke cloud!");
            closeVideoFormModal();
            loadVideoDatabase();
        }
    } catch (err) {
        console.error(err);
        errBanner.innerText = `Terjadi kesalahan internal: ${err.message}`;
        errBanner.style.display = 'block';
    }
}

async function deleteVideoItem() {
    if (!currentSelectedVideoId) return;
    if (!confirm("Apakah Anda yakin ingin menghapus data video ini secara permanen dari server Cloud?")) return;
    
    const updatedVideoList = allVideoRecords.filter(v => v.id != currentSelectedVideoId);
    const success = await syncDatabaseToGitHub('video', updatedVideoList, videoFileSha);
    
    if (success) {
        alert("Data video berhasil dihapus.");
        closeVideoFormModal();
        loadVideoDatabase();
    }
}

// ==========================================
// 12. TOKEN SECURITY CONTROL (ADMIN PANEL)
// ==========================================
function openTokenModal() {
    document.getElementById('token-modal').style.display = 'flex';
    document.getElementById('admin-token-input').value = getAuthToken();
    document.getElementById('token-modal-msg').innerText = "";
}

function closeTokenModal() { document.getElementById('token-modal').style.display = 'none'; }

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
        // Muat ulang kedua basis
