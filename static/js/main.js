/**
 * BigQuery Release Pulse - Client Logic
 * Handles feed fetching, search, filtering, layout toggles, and Tweet composer modal.
 */

document.addEventListener('DOMContentLoaded', () => {
    // --- State ---
    let releases = [];
    let activeCategory = 'all';
    let searchQuery = '';
    let currentLayout = 'timeline'; // 'timeline' or 'grid'
    let selectedRelease = null;
    let selectedTemplateStyle = 'punchy';

    // --- DOM Elements ---
    const refreshBtn = document.getElementById('refreshBtn');
    const refreshIcon = document.getElementById('refreshIcon');
    const statusBadge = document.getElementById('statusBadge');
    
    const searchInput = document.getElementById('searchInput');
    const clearSearchBtn = document.getElementById('clearSearchBtn');
    
    const typeFilters = document.getElementById('typeFilters');
    const viewTimeline = document.getElementById('viewTimeline');
    const viewGrid = document.getElementById('viewGrid');
    const feedContainer = document.getElementById('feedContainer');
    const feedList = document.getElementById('feedList');
    const loadingState = document.getElementById('loadingState');
    const emptyState = document.getElementById('emptyState');
    const resetFiltersBtn = document.getElementById('resetFiltersBtn');
    
    const statTotal = document.getElementById('statTotal');
    const statLastChecked = document.getElementById('statLastChecked');

    // --- Tweet Composer Elements ---
    const tweetModal = document.getElementById('tweetModal');
    const closeModalBtn = document.getElementById('closeModalBtn');
    const tweetContent = document.getElementById('tweetContent');
    const charCount = document.getElementById('charCount');
    const charWarning = document.getElementById('charWarning');
    const copyTweetBtn = document.getElementById('copyTweetBtn');
    const postTweetLink = document.getElementById('postTweetLink');
    const templatePills = document.querySelectorAll('.template-pill');
    
    const xPreviewText = document.getElementById('xPreviewText');
    const xPreviewTitle = document.getElementById('xPreviewTitle');
    
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toastMessage');

    // Initialize Lucide Icons
    lucide.createIcons();

    // --- Helper: Categorize type ---
    function getCategoryClass(type) {
        const t = type.toLowerCase();
        if (t.includes('feature') || t.includes('new feature')) return 'feature';
        if (t.includes('change') || t.includes('update')) return 'change';
        if (t.includes('fix') || t.includes('bug')) return 'fix';
        return 'other';
    }

    function getCategoryLabel(type) {
        const cls = getCategoryClass(type);
        return cls.charAt(0).toUpperCase() + cls.slice(1);
    }

    // --- Fetch Releases ---
    async function fetchReleases(forceRefresh = false) {
        setLoading(true);
        updateStatus('Connecting...', 'connecting');
        
        try {
            const response = await fetch(`/api/releases?refresh=${forceRefresh}`);
            const data = await response.json();
            
            if (response.ok && data.success) {
                releases = data.releases || [];
                updateStatus('Connected', 'connected');
                updateStats();
                renderFeed();
            } else {
                updateStatus('Sync Error', 'error');
                showToast(data.error || 'Failed to fetch release notes', true);
                if (data.releases && data.releases.length > 0) {
                    // Fallback to cache
                    releases = data.releases;
                    updateStats();
                    renderFeed();
                } else {
                    renderEmptyState(true, data.error || 'Failed to fetch release notes');
                }
            }
        } catch (error) {
            console.error('Fetch error:', error);
            updateStatus('Network Error', 'error');
            showToast('Unable to reach the server. Please check your connection.', true);
            renderEmptyState(true, 'Network Error. Could not connect to backend.');
        } finally {
            setLoading(false);
        }
    }

    // --- Set Loading UI State ---
    function setLoading(isLoading) {
        if (isLoading) {
            refreshBtn.disabled = true;
            refreshIcon.classList.add('spin');
            loadingState.style.display = 'flex';
            feedList.style.display = 'none';
            emptyState.style.display = 'none';
        } else {
            refreshBtn.disabled = false;
            refreshIcon.classList.remove('spin');
            loadingState.style.display = 'none';
            feedList.style.display = 'block';
        }
    }

    // --- Update Status Badge ---
    function updateStatus(text, state) {
        const dot = statusBadge.querySelector('.status-dot');
        const badgeText = statusBadge.querySelector('.status-text');
        
        badgeText.textContent = text;
        dot.className = 'status-dot'; // reset
        
        if (state === 'connected') {
            dot.classList.add('green');
        } else if (state === 'connecting') {
            dot.classList.add('yellow');
        } else {
            dot.classList.add('red');
        }
    }

    // --- Update Stats and Filter Counts ---
    function updateStats() {
        statTotal.textContent = releases.length;
        
        const now = new Date();
        const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        statLastChecked.textContent = timeString;

        // Count for categories
        const counts = {
            all: releases.length,
            feature: 0,
            change: 0,
            fix: 0,
            other: 0
        };

        releases.forEach(item => {
            const cat = getCategoryClass(item.type);
            if (counts[cat] !== undefined) {
                counts[cat]++;
            } else {
                counts.other++;
            }
        });

        // Set badges
        document.getElementById('count-all').textContent = counts.all;
        document.getElementById('count-feature').textContent = counts.feature;
        document.getElementById('count-change').textContent = counts.change;
        document.getElementById('count-fix').textContent = counts.fix;
        document.getElementById('count-other').textContent = counts.other;
    }

    // --- Render Feed List ---
    function renderFeed() {
        // Clear previous list
        feedList.innerHTML = '';

        // Filter releases
        const filtered = releases.filter(item => {
            const cat = getCategoryClass(item.type);
            const matchesCategory = (activeCategory === 'all' || cat === activeCategory);
            
            // Search text match
            const query = searchQuery.toLowerCase().trim();
            const matchesSearch = !query || 
                item.date.toLowerCase().includes(query) ||
                item.type.toLowerCase().includes(query) ||
                item.content_text.toLowerCase().includes(query);
                
            return matchesCategory && matchesSearch;
        });

        if (filtered.length === 0) {
            renderEmptyState(false);
            return;
        }

        emptyState.style.display = 'none';
        
        // Populate feed list
        filtered.forEach(item => {
            const card = document.createElement('article');
            const catClass = getCategoryClass(item.type);
            const catLabel = getCategoryLabel(item.type);
            
            card.className = 'release-card glass-card';
            card.setAttribute('data-id', item.id);
            card.setAttribute('data-type-cat', catClass);
            
            card.innerHTML = `
                <div class="release-card-header">
                    <div class="meta-info">
                        <span class="date-badge">
                            <i data-lucide="calendar"></i>
                            ${item.date}
                        </span>
                    </div>
                    <span class="type-tag ${catClass}">${catLabel}</span>
                </div>
                
                <div class="release-card-body">
                    ${item.content_html}
                </div>
                
                <div class="release-card-footer">
                    <a href="${item.link}" target="_blank" rel="noopener noreferrer" class="action-btn" title="View official release notes source">
                        <i data-lucide="external-link"></i>
                    </a>
                    <button class="action-btn share-btn" title="Compose draft and post on X (Twitter)">
                        <i data-lucide="twitter"></i>
                    </button>
                </div>
            `;
            
            // Wire share button click
            card.querySelector('.share-btn').addEventListener('click', () => {
                openTweetComposer(item);
            });
            
            feedList.appendChild(card);
        });

        // Initialize newly injected Lucide icons
        lucide.createIcons();
    }

    // --- Render Empty State ---
    function renderEmptyState(isError = false, errorMessage = '') {
        feedList.innerHTML = '';
        emptyState.style.display = 'flex';
        
        const titleEl = emptyState.querySelector('h3');
        const descEl = emptyState.querySelector('p');
        const iconEl = emptyState.querySelector('.empty-icon');
        const resetBtn = document.getElementById('resetFiltersBtn');

        if (isError) {
            titleEl.textContent = 'Failed to load updates';
            descEl.textContent = errorMessage || 'There was an issue fetching the BigQuery feed. Please check the RSS URL or try again later.';
            iconEl.innerHTML = '<i data-lucide="alert-triangle" style="color:var(--color-deprecation)"></i>';
            resetBtn.textContent = 'Retry Refresh';
            resetBtn.onclick = () => fetchReleases(true);
        } else {
            titleEl.textContent = 'No release notes found';
            descEl.textContent = 'We couldn\'t find any updates matching your search query or filter criteria.';
            iconEl.innerHTML = '<i data-lucide="search-code"></i>';
            resetBtn.textContent = 'Reset Filters';
            resetBtn.onclick = () => {
                searchInput.value = '';
                searchQuery = '';
                clearSearchBtn.style.display = 'none';
                setActiveCategory('all');
                renderFeed();
            };
        }
        lucide.createIcons();
    }

    // --- Filter Handlers ---
    function setActiveCategory(cat) {
        activeCategory = cat;
        
        // Style pills
        const pills = typeFilters.querySelectorAll('.filter-pill');
        pills.forEach(pill => {
            if (pill.getAttribute('data-type') === cat) {
                pill.classList.add('active');
            } else {
                pill.classList.remove('active');
            }
        });
    }

    typeFilters.addEventListener('click', (e) => {
        const pill = e.target.closest('.filter-pill');
        if (!pill) return;
        
        const cat = pill.getAttribute('data-type');
        setActiveCategory(cat);
        renderFeed();
    });

    // --- Search Handlers ---
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (searchQuery.trim().length > 0) {
            clearSearchBtn.style.display = 'flex';
        } else {
            clearSearchBtn.style.display = 'none';
        }
        renderFeed();
    });

    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        renderFeed();
    });

    // --- Layout Toggles ---
    viewTimeline.addEventListener('click', () => {
        currentLayout = 'timeline';
        viewTimeline.classList.add('active');
        viewGrid.classList.remove('active');
        feedContainer.className = 'feed-container timeline-layout';
    });

    viewGrid.addEventListener('click', () => {
        currentLayout = 'grid';
        viewGrid.classList.add('active');
        viewTimeline.classList.remove('active');
        feedContainer.className = 'feed-container grid-layout';
    });

    // Refresh click
    refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // --- Tweet Composer Functions ---

    // Clean text to avoid excessive length and clean tags
    function createSnippet(text, maxLength = 180) {
        if (text.length <= maxLength) return text;
        const sub = text.substring(0, maxLength);
        // Trim at last word boundary
        const lastSpace = sub.lastIndexOf(' ');
        if (lastSpace > 30) {
            return sub.substring(0, lastSpace) + '...';
        }
        return sub + '...';
    }

    // Compose template draft
    function generateTweetText(item, style) {
        const typeLabel = getCategoryLabel(item.type);
        const snippet = createSnippet(item.content_text, 170);
        const link = item.link;

        switch(style) {
            case 'punchy':
                return `🚀 BigQuery [${typeLabel}] update:\n\n"${snippet}"\n\nRead details: ${link}\n#BigQuery #GCP`;
            case 'summary':
                return `📅 Date: ${item.date}\n🔧 BigQuery: ${typeLabel}\n\n📝 Note: ${snippet}\n\n🔗 ${link}`;
            case 'formal':
                return `Google Cloud BigQuery release update regarding ${typeLabel.toLowerCase()} implementations:\n\n"${snippet}"\n\nRelease notes documentation: ${link}`;
            default:
                return `🚀 BigQuery [${typeLabel}] update: ${snippet} ${link}`;
        }
    }

    // Open composer modal
    function openTweetComposer(item) {
        selectedRelease = item;
        tweetModal.classList.add('open');
        
        // Select active template pill
        setTemplateStyle(selectedTemplateStyle);
        
        // Set link title mockup
        xPreviewTitle.textContent = `BigQuery Release Notes (${item.date})`;
        
        // focus textarea
        tweetContent.focus();
    }

    function setTemplateStyle(style) {
        selectedTemplateStyle = style;
        
        // UI styling
        templatePills.forEach(pill => {
            if (pill.getAttribute('data-style') === style) {
                pill.classList.add('active');
            } else {
                pill.classList.remove('active');
            }
        });

        // Regenerate content
        if (selectedRelease) {
            const draft = generateTweetText(selectedRelease, style);
            tweetContent.value = draft;
            updateTweetPreview();
        }
    }

    // Update Tweet character calculations and preview
    function updateTweetPreview() {
        const text = tweetContent.value;
        const len = text.length;
        charCount.textContent = len;

        // Color highlighting on limit warning
        if (len > 280) {
            charCount.style.color = 'var(--color-deprecation)';
            charWarning.style.display = 'block';
            copyTweetBtn.disabled = true;
        } else {
            charCount.style.color = len > 260 ? 'var(--color-change)' : 'var(--text-secondary)';
            charWarning.style.display = 'none';
            copyTweetBtn.disabled = false;
        }

        // Live preview text update
        // Format links in tweet text preview to look like clickable blue text
        let previewHtml = escapeHtml(text)
            .replace(/(https?:\/\/[^\s]+)/g, '<span class="x-link-mention">$1</span>')
            .replace(/(#[a-zA-Z0-9_]+)/g, '<span class="x-hashtag">$1</span>');
            
        xPreviewText.innerHTML = previewHtml.replace(/\n/g, '<br>');

        // Update tweet link href
        postTweetLink.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    }

    function escapeHtml(unsafe) {
        return unsafe
             .replace(/&/g, "&amp;")
             .replace(/</g, "&lt;")
             .replace(/>/g, "&gt;")
             .replace(/"/g, "&quot;")
             .replace(/'/g, "&#039;");
    }

    // Template Selector Clicks
    templatePills.forEach(pill => {
        pill.addEventListener('click', () => {
            const style = pill.getAttribute('data-style');
            setTemplateStyle(style);
        });
    });

    // Content change event
    tweetContent.addEventListener('input', updateTweetPreview);

    // Close Modal
    function closeTweetComposer() {
        tweetModal.classList.remove('open');
        selectedRelease = null;
    }

    closeModalBtn.addEventListener('click', closeTweetComposer);
    
    // Close on clicking outside modal-card
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            closeTweetComposer();
        }
    });

    // Escape key closes modal
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && tweetModal.classList.contains('open')) {
            closeTweetComposer();
        }
    });

    // --- Toast Handler ---
    function showToast(message, isError = false) {
        toastMessage.textContent = message;
        toast.className = 'toast-notification show';
        
        const toastIcon = toast.querySelector('.toast-icon');
        if (isError) {
            toastIcon.setAttribute('data-lucide', 'alert-triangle');
            toastIcon.style.color = 'var(--color-deprecation)';
        } else {
            toastIcon.setAttribute('data-lucide', 'check-circle');
            toastIcon.style.color = 'var(--color-feature)';
        }
        
        lucide.createIcons();

        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }

    // --- Copy Draft to Clipboard ---
    copyTweetBtn.addEventListener('click', () => {
        const text = tweetContent.value;
        if (text.length > 280) {
            showToast('Cannot copy draft: exceeds 280 character limit', true);
            return;
        }
        
        navigator.clipboard.writeText(text).then(() => {
            showToast('Draft copied to clipboard!');
        }).catch(err => {
            console.error('Error copying text:', err);
            showToast('Copy failed. Please manually select and copy.', true);
        });
    });

    // Fetch releases on load
    fetchReleases();
});
