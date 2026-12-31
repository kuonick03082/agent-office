// FICTIONAL DEMO DATA for the portfolio edition (python build.py --portfolio → dist/portfolio/index.html).
// Every project, path, commit, date and count below is invented for demonstration. Nothing here comes from a real folder.
// 作品集英文版的虛構示範資料：結構跟 data/sample/office-state.js 一樣（欄位說明看那份開頭），內容全部是編的，跟 Nick 真正的專案無關。
// 不准放任何真實專案名、路徑、家人或地點；build.py --portfolio 會用 tools/leak_words.txt 掃輸出檔，出現就擋下。
//
// 這份資料示範畫面上的每一種狀態：
//   卡住（有卡點＋3 天以上）      Weekend woodworking bench（Home，非 git）、Tax receipts sorting（Finance，私密）
//   有卡點但這幾天還在動          Recipe archive（今天有 commit）
//   等你（英文規則）              Newsletter redesign（"Waiting on Nick…"，而且卡住）、Budget dashboard（"Nick to decide…"）、Photo book 2025（私密）
//   STATUS 可能過期              Newsletter redesign（stale 3）
//   這週剛搬進倉庫（14–20 天）     Team wiki cleanup（16 天）
//   冷凍／暫停                   Pixel-art calendar（frozen）、Board game rulebook（卡在寫 Paused）
//   沒有 STATUS.md               Sticker shop（桌上）、Camping gear checklist（倉庫，私密）
//   非 git                       Weekend woodworking bench（activity status）、Garden planner（activity mtime，讀上一層共用的 STATUS）
//   今天有 commit                Conference talk deck、Recipe archive、Weekly review template
//   加班                         Ventures（overtime）
//   排程有一個漏跑、研究今天剛出（NEW）、點子 11 個（4 個超過 30 天）、決策 D-027、等你清單 2 件
window.OFFICE_STATE = {
  source: 'portfolio',
  generatedAt: '2026-09-10T09:40:00',
  departments: {
    chief:    { status: 'ok' },
    cfo:      { status: 'alert' },
    personal: { status: 'ok' },
    family:   { status: 'ok' },
    work:     { status: 'warn' },
    biz:      { status: 'ok', overtime: true },
    home:     { status: 'ok', label: 'Home' },     // not in the registry: shows auto color, generic look and its own area
  },
  projects: [
    { dept: 'chief', name: 'Weekly review template', path: '~/projects/weekly-review', days: 0, updated: '2026-09-10', lastCommit: '2026-09-10',
      progress: 'Friday checklist now pulls every project’s next step into one page.', next: 'Add a “decided this week” section and try it on Friday.', blocked: '',
      missing: ['Monthly roll-up view'], commits: ['2026-09-10 Group next steps by department', '2026-09-09 Friday checklist draft', '2026-09-08 Create project'] },

    { dept: 'work', name: 'Conference talk deck', path: '~/projects/talk-deck', days: 0, updated: '2026-09-10', lastCommit: '2026-09-10',
      progress: '24 slides outlined; the first 10 have final visuals.', next: 'Finish the demo section and do a timed 20-minute run-through.', blocked: '',
      missing: ['Speaker notes for slides 11–24', 'Backup demo video'], commits: ['2026-09-10 Demo section storyboard', '2026-09-10 Slides 8–10 final visuals', '2026-09-09 Tighten the opening story'] },
    { dept: 'work', name: 'Newsletter redesign', path: '~/projects/newsletter', days: 5, updated: '2026-09-02', lastCommit: '2026-09-05', stale: 3,
      progress: 'Two header layouts built; the body template works in three email clients.', next: 'Pick a header, then send a test issue to five readers.',
      blocked: 'Waiting on Nick to pick one of the two header layouts',
      missing: ['Dark-mode check', 'Footer links'], commits: ['2026-09-05 Header layout B', '2026-09-04 Header layout A', '2026-09-02 Body template passes client tests'] },
    { dept: 'work', name: 'Team wiki cleanup', path: '~/projects/wiki-cleanup', days: 16, updated: '2026-08-25', lastCommit: '2026-08-25',
      progress: 'Archived 40 outdated pages.', next: 'Merge the three onboarding pages into one.', blocked: '',
      missing: ['Search tags'], commits: ['2026-08-25 Archive outdated pages', '2026-08-22 Page inventory', '2026-08-21 Create project'] },

    { dept: 'biz', name: 'Recipe archive', path: '~/projects/recipe-archive', days: 0, updated: '2026-09-10', lastCommit: '2026-09-10',
      progress: '212 of 340 recipe cards imported and tagged.', next: 'Import the remaining cards in smaller batches.',
      blocked: 'Image search API quota runs out mid-import',
      missing: ['Print layout', 'Shopping list export'], commits: ['2026-09-10 Batch import with retry', '2026-09-10 Tag cards by season', '2026-09-09 Card photo cropping'] },
    { dept: 'biz', name: 'Budget dashboard', path: '~/projects/budget-dashboard', days: 2, updated: '2026-09-08', lastCommit: '2026-09-08',
      progress: 'Category chart and CSV import work with sample numbers.', next: 'Build whichever view is chosen, then add goals.',
      blocked: 'Nick to decide: monthly or weekly view first',
      missing: ['Goals', 'Mobile layout'], commits: ['2026-09-08 CSV import', '2026-09-07 Category chart', '2026-09-06 Create project'] },
    { dept: 'biz', name: 'Sticker shop', path: '~/projects/sticker-shop', days: 6, noStatus: true },
    { dept: 'biz', name: 'Pixel-art calendar', path: '~/projects/pixel-calendar', days: 38, frozen: true, updated: '2026-08-03', lastCommit: '2026-08-03',
      progress: 'Twelve month illustrations sketched; frozen for now.', next: '(Frozen) Pick it back up after the conference talk.', blocked: '',
      missing: ['Color pass'], commits: ['2026-08-03 December sketch', '2026-08-01 Palette', '2026-07-28 Create project'] },
    { dept: 'biz', name: 'Board game rulebook', path: '~/projects/rulebook', days: 9, updated: '2026-09-01', lastCommit: '2026-09-01',
      progress: 'Rules draft v2 written.', next: 'Playtest with four people.', blocked: 'Paused until the talk is done',
      missing: ['Playtest notes'], commits: ['2026-09-01 Rules draft v2', '2026-08-30 Card list', '2026-08-28 Create project'] },

    { dept: 'home', name: 'Weekend woodworking bench', path: '~/projects/home/workbench', days: 3, activity: 'status', updated: '2026-09-07',
      progress: 'Legs and stretchers cut; the top is glued up.', next: 'Flatten the top and drill the vise holes.', blocked: 'Hardwood for the vise jaws is back-ordered until next week',
      missing: ['Vise hardware', 'Finish oil'] },
    { dept: 'home', name: 'Garden planner', path: '~/projects/home/garden', days: 1, activity: 'mtime', statusFrom: '~/projects/home/STATUS.md', updated: '2026-09-09',
      progress: 'Bed layout drawn for spring.', next: 'Order seeds for the two new beds.', blocked: '' },

    { dept: 'cfo', name: 'Tax receipts sorting', path: '~/projects/receipts', days: 4, private: true, updated: '2026-09-06', lastCommit: '2026-09-06',
      next: '(demo) Match receipts to the March statement', blocked: '(demo) Two receipts missing from March' },
    { dept: 'personal', name: 'Learn Japanese N4', path: '~/projects/japanese-n4', days: 1, private: true, updated: '2026-09-09', lastCommit: '2026-09-09',
      next: '(demo) Finish lesson 18 flashcards', blocked: '' },
    { dept: 'personal', name: 'Camping gear checklist', path: '~/projects/camping-gear', days: 26, private: true, noStatus: true },
    { dept: 'family', name: 'Photo book 2025', path: '~/projects/photo-book', days: 2, private: true, updated: '2026-09-08', lastCommit: '2026-09-08',
      next: '(demo) Lay out the summer spread', blocked: '(demo) Waiting on Nick to choose the cover photo' },
  ],
  waitingOnNick: [
    { dept: 'family', label: 'Sample item' },
    { dept: 'personal', label: 'Sample item' },
  ],
  office: {
    schedules: [
      { id: 'scan', label: 'Daily scan', lastRun: '2026-09-08T08:03:00', ok: false },
      { id: 'research', label: 'Research (Mon/Thu)', lastRun: '2026-09-10T07:41:00', ok: true },
    ],
    ideas: { count: 11, oldCount: 4, frozen: 2 },
    research: { latest: '2026-09-10' },
    decisions: { latest: 'D-027', date: '2026-09-09', count: 27 },
  },
  shared: { peers: [], items: [] },
};
