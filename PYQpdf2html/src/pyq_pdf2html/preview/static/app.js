let currentProg = '';
    let currentSubj = '';
    let currentPdfs = [];
    let activePaperId = null;
    let activeFilename = null;
    let pdfViewMode = 'images';
    let rawLogs = [];

    const PREFS_KEY = 'pyq_pdf2html_prefs_v1';
    function getPrefs() {
      try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; }
    }
    function setPrefs(patch) {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...getPrefs(), ...patch })); } catch {}
    }

    function setPdfViewMode(mode) {
      pdfViewMode = mode;
      document.getElementById('pdfModeImgBtn').classList.toggle('active', mode === 'images');
      document.getElementById('pdfModePdfBtn').classList.toggle('active', mode === 'pdf');
      setPrefs({ pdfViewMode: mode });
      if (activePaperId && activeFilename) previewPaper(activePaperId, activeFilename, null);
    }

    function switchTab(tab) {
      document.getElementById('previewView').classList.toggle('hidden', tab !== 'preview');
      document.getElementById('logsView').classList.toggle('hidden', tab !== 'logs');
      document.getElementById('tabPreviewBtn').classList.toggle('active', tab === 'preview');
      document.getElementById('tabLogsBtn').classList.toggle('active', tab === 'logs');
      setPrefs({ activeTab: tab });
    }

    function applyTheme(theme) {
      const t = ['dark', 'light', 'sepia'].includes(theme) ? theme : 'dark';
      document.documentElement.dataset.theme = t;
      const sel = document.getElementById('themeSelect');
      if (sel) sel.value = t;
      setPrefs({ theme: t });
    }

    async function init() {
      const prefs = getPrefs();
      applyTheme(prefs.theme || 'dark');
      if (prefs.mode) document.getElementById('modeSelect').value = prefs.mode;
      if (typeof prefs.force === 'boolean') document.getElementById('forceCb').checked = prefs.force;
      if (prefs.logLevel) document.getElementById('logLevelFilter').value = prefs.logLevel;
      document.getElementById('autoScrollCb').checked = !!prefs.logAutoScroll;
      if (prefs.activeTab) switchTab(prefs.activeTab);
      if (prefs.pdfViewMode) {
        pdfViewMode = prefs.pdfViewMode;
        document.getElementById('pdfModeImgBtn').classList.toggle('active', pdfViewMode === 'images');
        document.getElementById('pdfModePdfBtn').classList.toggle('active', pdfViewMode === 'pdf');
      }
      if (prefs.paperId) activePaperId = prefs.paperId;

      const res = await fetch('/api/catalog/programs');
      const data = await res.json();
      const pill = document.getElementById('apiKeyPill');
      pill.textContent = data.has_api_key ? 'API Key Ready' : 'Missing GEMINI_API_KEY in .env';
      pill.className = 'badge ' + (data.has_api_key ? 'VALIDATED' : 'FAILED');

      const progSel = document.getElementById('progSelect');
      progSel.innerHTML = data.programs.map(p => `<option value="${p}">${p}</option>`).join('');
      if (data.programs.length) {
        currentProg = (prefs.program && data.programs.includes(prefs.program))
          ? prefs.program
          : (data.programs.includes('MCA_NEW') ? 'MCA_NEW' : data.programs[0]);
        progSel.value = currentProg;
        await loadSubjects(currentProg);
      }
      await loadPrompt();
      pollJob();
    }

    const STATE_COLORS = { done: '#4ade80', partial: '#facc15', none: '#fb7185' };
    function syncSubjSelectColor() {
      const subjSel = document.getElementById('subjSelect');
      const opt = subjSel.selectedOptions[0];
      subjSel.style.color = opt ? (opt.dataset.color || 'var(--text)') : 'var(--text)';
    }

    async function loadSubjects(prog, keepCurrent = false) {
      const prefs = getPrefs();
      const res = await fetch(`/api/catalog/subjects?program=${encodeURIComponent(prog)}`);
      const data = await res.json();
      const subjSel = document.getElementById('subjSelect');
      const bySem = new Map();
      for (const s of data.subjects) {
        const sem = s.semester || 'Other';
        if (!bySem.has(sem)) bySem.set(sem, []);
        bySem.get(sem).push(s);
      }
      subjSel.innerHTML = Array.from(bySem.entries()).map(([sem, items]) => {
        const opts = items.map(s => {
          const col = STATE_COLORS[s.progress_state] || '#fb7185';
          const expTag = s.exported_count > 0 ? ` ✓${s.exported_count}` : '';
          return `<option value="${s.subject_code}" data-color="${col}" style="color:${col};background:var(--opt-bg);">${s.subject_code} (${s.done_count}/${s.pdf_count}${expTag})</option>`;
        }).join('');
        return `<optgroup label="${sem}" style="color:var(--muted);background:var(--opt-grp);">${opts}</optgroup>`;
      }).join('');
      if (data.subjects.length) {
        const preferred = keepCurrent ? currentSubj : prefs.subject;
        const hasSaved = preferred && data.subjects.some(s => s.subject_code === preferred);
        const has212 = data.subjects.some(s => s.subject_code === 'MCS-212');
        currentSubj = hasSaved ? preferred : (has212 ? 'MCS-212' : data.subjects[0].subject_code);
        subjSel.value = currentSubj;
        syncSubjSelectColor();
        setPrefs({ program: currentProg, subject: currentSubj });
        if (!keepCurrent) await loadPdfs();
      }
    }

    async function loadPdfs() {
      const res = await fetch(`/api/catalog/pdfs?program=${encodeURIComponent(currentProg)}&subject=${encodeURIComponent(currentSubj)}`);
      const data = await res.json();
      currentPdfs = data.pdfs;
      const list = document.getElementById('pdfList');
      list.innerHTML = currentPdfs.map((p, idx) => `
        <div class="pdf-item ${p.paper_id === activePaperId ? 'active' : ''}" data-paper-id="${p.paper_id}" onclick="previewPaper('${p.paper_id}', '${p.filename}', event)">
          <input type="checkbox" class="pdf-cb" data-filename="${p.filename}" data-status="${p.status}" onclick="event.stopPropagation()" />
          <span class="pdf-name" title="${p.filename}">${p.filename}</span>
          <span class="badge ${p.exported ? 'EXPORTED' : p.status}">${p.exported ? 'EXPORTED' : p.status}</span>
        </div>
      `).join('');

      const exportBtn = document.getElementById('exportBtn');
      const readyCount = currentPdfs.filter(p => p.status === 'VALIDATED' && !p.exported).length;
      const exportedCount = currentPdfs.filter(p => p.exported).length;
      const processableCount = currentPdfs.filter(p => p.status === 'VALIDATED' || p.exported).length;
      exportBtn.classList.remove('success', 'export-done', 'export-ready', 'export-idle');
      if (exportedCount > 0 && readyCount === 0 && exportedCount >= processableCount) {
        exportBtn.classList.add('export-done');
        exportBtn.textContent = `3. Exported to Q-Bank (${exportedCount}/${currentPdfs.length})`;
      } else if (readyCount > 0) {
        exportBtn.classList.add('export-ready');
        exportBtn.textContent = `3. Export to Q-Bank (${readyCount} ready${exportedCount ? ', ' + exportedCount + ' done' : ''})`;
      } else {
        exportBtn.classList.add('export-idle');
        exportBtn.textContent = '3. Export Validated to Q-Bank';
      }

      if (currentPdfs.length) {
        const target = currentPdfs.find(p => p.paper_id === activePaperId)
          || currentPdfs.find(p => p.status !== 'PENDING')
          || currentPdfs[0];
        if (target) await previewPaper(target.paper_id, target.filename, null);
      }
    }

    function selectAll(checked) {
      document.querySelectorAll('.pdf-cb').forEach(cb => cb.checked = checked);
    }
    function selectPending() {
      document.querySelectorAll('.pdf-cb').forEach(cb => cb.checked = (cb.dataset.status === 'PENDING' || cb.dataset.status === 'FAILED'));
    }

    async function previewPaper(paperId, filename, ev) {
      activePaperId = paperId;
      activeFilename = filename;
      setPrefs({ paperId });
      document.getElementById('activePaperLabel').textContent = `${currentProg} / ${currentSubj} / ${filename}`;
      document.querySelectorAll('.pdf-item').forEach(el => el.classList.toggle('active', el.dataset.paperId === paperId));

      const res = await fetch(`/api/paper?program=${encodeURIComponent(currentProg)}&subject=${encodeURIComponent(currentSubj)}&id=${encodeURIComponent(paperId)}&filename=${encodeURIComponent(filename)}`);
      const data = await res.json();

      const pdfPane = document.getElementById('pdfPane');
      if (pdfViewMode === 'pdf') {
        const pdfUrl = `/api/pdf?program=${encodeURIComponent(currentProg)}&subject=${encodeURIComponent(currentSubj)}&filename=${encodeURIComponent(filename)}`;
        pdfPane.style.display = 'flex';
        pdfPane.style.flexDirection = 'column';
        pdfPane.innerHTML = `<iframe src="${pdfUrl}" style="width:100%; flex:1; min-height:600px; border:none; border-radius:6px; background:#fff;"></iframe>`;
      } else {
        pdfPane.style.display = 'block';
        pdfPane.innerHTML = (data.page_urls || []).map((u, i) =>
          `<div style="margin-bottom:4px;color:var(--muted);font-size:12px;">Page ${i + 1}</div><img class="page-img" src="${u}" />`
        ).join('') || '<p>No pages rendered.</p>';
      }

      const htmlPane = document.getElementById('htmlPane');
      if (!data.document) {
        htmlPane.innerHTML = `<div style="padding:20px;color:var(--muted);">Not extracted yet. Select the checkbox on the left and click <strong>Process Selected</strong>.</div>`;
        return;
      }
      const val = data.checkpoint?.validation;
      let valHtml = '';
      if (val) {
        const errHtml = val.errors.length ? `<ul style="margin:4px 0 0 18px;">${val.errors.map(e => `<li style="color:var(--err)">${e}</li>`).join('')}</ul>` : '';
        const warnHtml = val.warnings.length
          ? `<details style="margin-top:4px;"><summary style="cursor:pointer;color:var(--warn);">${val.warnings.length} warning(s) — click to view</summary><ul style="margin:4px 0 0 18px;">${val.warnings.map(w => `<li style="color:var(--warn)">${w}</li>`).join('')}</ul></details>`
          : '';
        valHtml = `<div style="margin-bottom:8px;font-size:12px;"><strong>Validation:</strong> ${val.is_valid ? '<span style="color:var(--ok)">VALID</span>' : '<span style="color:var(--err)">ERRORS</span>'}${errHtml}${warnHtml}</div>`;
      }

      const htmlUrl = `/api/paper-html?program=${encodeURIComponent(currentProg)}&subject=${encodeURIComponent(currentSubj)}&id=${encodeURIComponent(paperId)}`;
      htmlPane.style.display = 'flex';
      htmlPane.style.flexDirection = 'column';
      htmlPane.innerHTML = valHtml + `<iframe src="${htmlUrl}" style="width:100%; flex:1; min-height:600px; border:none; border-radius:8px; background:#f8fafc;"></iframe>`;
    }

    document.getElementById('themeSelect').addEventListener('change', e => applyTheme(e.target.value));
    document.getElementById('progSelect').addEventListener('change', e => { currentProg = e.target.value; activePaperId = null; setPrefs({ program: currentProg, paperId: null }); loadSubjects(currentProg); });
    document.getElementById('subjSelect').addEventListener('change', e => { currentSubj = e.target.value; activePaperId = null; syncSubjSelectColor(); setPrefs({ subject: currentSubj, paperId: null }); loadPdfs(); });
    document.getElementById('modeSelect').addEventListener('change', e => setPrefs({ mode: e.target.value }));
    document.getElementById('forceCb').addEventListener('change', e => setPrefs({ force: e.target.checked }));
    document.getElementById('logLevelFilter').addEventListener('change', e => { setPrefs({ logLevel: e.target.value }); renderLogs(); });

    async function startJob(action) {
      const files = Array.from(document.querySelectorAll('.pdf-cb:checked')).map(cb => cb.dataset.filename);
      if (!files.length) { alert('Please check at least 1 PDF.'); return; }
      const force = document.getElementById('forceCb').checked;
      const mode = document.getElementById('modeSelect').value;
      const res = await fetch('/api/job/start', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ program: currentProg, subject: currentSubj, files, force, mode, action })
      });
      const data = await res.json();
      if (!data.ok) alert(data.error);
      else {
        wasRunning = true;
        switchTab('logs');
      }
    }

    document.getElementById('processBtn').addEventListener('click', () => startJob('extract'));
    document.getElementById('resolveBtn').addEventListener('click', () => startJob('resolve_diagrams'));

    document.getElementById('stopBtn').addEventListener('click', () => fetch('/api/job/stop', { method: 'POST' }));

    document.getElementById('exportBtn').addEventListener('click', async () => {
      const res = await fetch(`/api/export?program=${encodeURIComponent(currentProg)}&subject=${encodeURIComponent(currentSubj)}`, { method: 'POST' });
      const data = await res.json();
      alert(data.ok ? `Exported ${data.summary.exported_papers.length} paper(s) to ${data.summary.out_dir}` : data.error);
      await loadSubjects(currentProg, true);
      await loadPdfs();
    });

    async function loadPrompt() {
      const res = await fetch('/api/prompt');
      const data = await res.json();
      document.getElementById('promptEditor').value = data.prompt;
    }
    async function savePrompt() {
      const prompt = document.getElementById('promptEditor').value;
      await fetch('/api/prompt', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ prompt }) });
      document.getElementById('promptMsg').textContent = 'Saved!';
      setTimeout(() => document.getElementById('promptMsg').textContent = '', 2500);
    }
    async function resetPrompt() {
      const res = await fetch('/api/prompt/reset', { method: 'POST' });
      const data = await res.json();
      document.getElementById('promptEditor').value = data.prompt;
      document.getElementById('promptMsg').textContent = 'Reset to default.';
    }

    function toggleAutoScroll(enabled) {
      setPrefs({ logAutoScroll: !!enabled });
      if (enabled) {
        const box = document.getElementById('logsBox');
        if (box) box.scrollTop = box.scrollHeight;
      }
    }

    function renderLogs() {
      const box = document.getElementById('logsBox');
      if (!rawLogs.length) { box.textContent = 'No logs yet.'; return; }
      const lvl = document.getElementById('logLevelFilter').value;
      const q = document.getElementById('logSearch').value.trim().toLowerCase();
      const filtered = rawLogs.filter(line => {
        const u = line.toUpperCase();
        if (lvl === 'ERROR' && !u.includes('ERROR') && !u.includes('FATAL')) return false;
        if (lvl === 'WARN' && !u.includes('WARN')) return false;
        if (lvl === 'OK' && !u.includes('OK ') && !u.includes('VALID')) return false;
        if (q && !line.toLowerCase().includes(q)) return false;
        return true;
      });
      box.textContent = filtered.length ? filtered.join('\n') : 'No matching log lines.';
      const autoCb = document.getElementById('autoScrollCb');
      if (autoCb && autoCb.checked) {
        box.scrollTop = box.scrollHeight;
      }
    }

    async function copyLogs() {
      const text = document.getElementById('logsBox').textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        document.getElementById('copyLogMsg').textContent = 'Copied!';
        setTimeout(() => document.getElementById('copyLogMsg').textContent = '', 2000);
      } catch (e) {
        alert('Copy failed: ' + e);
      }
    }

    let wasRunning = false;
    async function pollJob() {
      try {
        const res = await fetch('/api/job');
        const st = await res.json();
        document.getElementById('processBtn').disabled = st.running;
        document.getElementById('resolveBtn').disabled = st.running;
        document.getElementById('stopBtn').disabled = !st.running;
        const pct = st.total ? Math.round((st.completed / st.total) * 100) : 0;
        document.getElementById('progressBar').style.width = pct + '%';
        const pageInfo = st.total_pages ? ` (Page ${st.current_page}/${st.total_pages})` : '';
        document.getElementById('progressText').textContent = st.running
          ? `Processing ${st.current_paper || '...'}${pageInfo} — ${st.completed}/${st.total} PDF(s)`
          : (st.total ? `Finished ${st.completed}/${st.total}` : 'Idle');
        document.getElementById('errorBanner').textContent = st.last_error ? `Error: ${st.last_error}` : '';
        const usagePill = document.getElementById('apiUsagePill');
        if (usagePill) {
          const calls = st.api_calls || 0;
          const tot = (st.total_tokens || 0).toLocaleString();
          const inp = (st.prompt_tokens || 0).toLocaleString();
          const out = (st.output_tokens || 0).toLocaleString();
          usagePill.textContent = `API: ${calls} call${calls === 1 ? '' : 's'} | ${tot} tokens`;
          usagePill.title = `Input: ${inp} tokens | Output: ${out} tokens`;
        }
        if (st.logs) {
          rawLogs = st.logs;
          renderLogs();
        }
        if (wasRunning && !st.running) {
          await loadSubjects(currentProg, true);
          await loadPdfs();
        }
        wasRunning = st.running;
      } catch (e) {}
      setTimeout(pollJob, 1200);
    }

    init();
