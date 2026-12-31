// 中英字串表（2026-09-13，作品集英文版）：畫面上所有看得到的字都從這裡拿。
// 語言：build 旗標 window.AO_BUILD.lang（python build.py --portfolio → 'en'），網址 ?lang=zh|en 可以蓋過；都沒有就是中文。
// 中文版的字跟改版前一字不差（zh 欄＝原本的字），本機真實資料版、模擬資料版行為不變。
// 用法：I18N.t('board.stuck')、I18N.t('board.ago', { d: 3 })；值可以是字串（{變數} 會被換掉）或函式 (vars) => 字串。
// index.html 的靜態字：中文直接寫在 HTML 裡；英文時才依 data-i18n（textContent）／data-i18n-html／data-i18n-aria／data-i18n-title 換掉。
// 依賴 window.OFFICE_STATE（徽章要知道是示範還是真實資料），所以放在資料之後、org.js 之前。
(function () {
  const B = window.AO_BUILD || {};
  let lang = 'zh';
  try { const q = (new URLSearchParams(location.search).get('lang') || '').toLowerCase(); lang = q === 'en' || q === 'zh' ? q : B.lang === 'en' ? 'en' : 'zh'; } catch (e) { lang = B.lang === 'en' ? 'en' : 'zh'; }
  const en = lang === 'en';

  const X = {
    // ---------- index.html 靜態字 ----------
    'html.canvas': ['3D 辦公室，裡面的 agent 角色依模擬資料工作', '3D office where department agents work from the demo data'],
    'html.nogl': ['這個瀏覽器無法啟用 WebGL，辦公室無法顯示。', 'This browser can’t run WebGL, so the office can’t be shown.'],
    'html.loc': ['今天的地方', 'Today’s place'],
    'html.badge.sample': ['模擬資料', 'Demo data'],
    'html.badge.real': ['真實資料・只在本機', 'Real data · local only'],
    'html.credit': ['角色與家具 KayKit（CC0）', '3D art: KayKit (CC0)'],
    'html.locName': ['今天在…', 'Today in…'],
    'html.locBack': ['↩ 今天的地方', '↩ Today’s place'],
    'html.locRoll': ['🎲 換個地方', '🎲 Somewhere else'],
    'html.locOpen': ['展開地點', 'Expand location'],
    'html.locClose': ['收起地點', 'Collapse location'],
    'html.next': ['下一步', 'Next Steps'],
    'html.showPriv': ['顯示私密部門', 'Show private departments'],
    'html.hidePriv': ['收起私密部門', 'Hide private departments'],
    'html.today': ['今天', 'Today'],
    'html.hint': ['點一個部門，<span class="hint-d">左邊</span><span class="hint-m">「下一步」</span>只看它的專案', 'Pick a department to filter Next Steps'],
    'html.looksOpen': ['👤 換造型', '👤 Change look'],
    'html.sigAria': ['辦公室裡的小物件', 'Office objects'],
    'html.bigLabel': ['辦公室後面的即時看板', 'Live board behind the office'],
    'html.bigBtn': ['📺 大螢幕<i aria-hidden="true"></i>', '📺 Big screen<i aria-hidden="true"></i>'],
    'html.looks': ['換造型', 'Change look'],
    'html.looksClose': ['關閉換造型', 'Close Change look'],
    'html.looksWho': ['要換誰', 'Who to restyle'],
    'html.reset': ['恢復預設', 'Reset'],
    'html.resetAll': ['全部恢復預設', 'Reset all'],
    'html.cam': ['鏡頭', 'Camera'],
    'html.viewAll': ['看全部', 'View all'],
    'html.tabs': ['面板', 'Panels'],
    'html.tabNext': ['下一步', 'Next'],
    'html.tabToday': ['今天', 'Today'],
    'html.tabLooks': ['換造型', 'Look'],
    'html.filtered': ['（篩選中）', '(filtered)'],

    // ---------- org.js ----------
    'dept.chief': ['幕僚長', 'Chief of Staff'],
    'dept.cfo': ['CFO', 'Finance'],
    'dept.personal': ['個人部', 'Personal'],
    'dept.family': ['家庭部', 'Family'],
    'dept.work': ['工作部', 'Work'],
    'dept.biz': ['創業部', 'Ventures'],
    'dept.home': ['住家部', 'Home'],
    'stress.name': [(v) => `壓力測試 ${v.dept} ${v.i}`, (v) => `Stress test ${v.dept} ${v.i}`],
    'stress.next': ['（壓力測試假專案）', '(stress-test placeholder)'],
    'sched.short.scan': ['巡檢', 'Scan'],
    'sched.short.research': ['研究', 'Research'],
    'sched.unknown': [(v) => `${v.label}：讀不到最後一次的時間 ⚪`, (v) => `${v.label}: last run unknown ⚪`],
    'sched.late': [(v) => `${v.label}：最後一次 ${v.when}，${v.ago} 天沒跑 🔴`, (v) => `${v.label}: last run ${v.when}, ${v.ago} ${v.ago === 1 ? 'day' : 'days'} ago 🔴`],
    'sched.ok': [(v) => `${v.label}：最後一次 ${v.when} ✅`, (v) => `${v.label}: last run ${v.when} ✅`],
    'sig.rackNone': ['排程：沒有資料 ⚪', 'Schedules: no data ⚪'],
    'sig.mail': [(v) => `${v.count} 件等你：看左邊標「等你」的專案` + (v.list ? `（其中 ${v.list} 件在人生辦公室的等你清單）` : ''),
      (v) => `${v.count} ${v.count === 1 ? 'thing needs' : 'things need'} you: see projects tagged “Needs you”` + (v.list ? ` (${v.list} on the office to-do list)` : '')],
    'sig.mailNone': ['沒有等你的事 ✉', 'Nothing is waiting on you ✉'],
    'sig.ideasUnknown': ['點子：讀不到 backlog', 'Ideas: backlog unreadable'],
    'sig.ideas': [(v) => `點子 ${v.count} 個` + (v.old ? `（${v.old} 個超過 30 天）` : '') + '：到人生辦公室頻道開董事會時清一清',
      (v) => `${v.count} ${v.count === 1 ? 'idea' : 'ideas'}` + (v.old ? ` (${v.old} older than 30 days)` : '') + ': prune them at the next board meeting'],
    'sig.ideasNone': ['點子清單是空的', 'The idea list is empty'],
    'sig.research': [(v) => `最新研究報告 ${v.label}（${v.ago === 0 ? '今天' : v.ago + ' 天前'}` + (v.isNew ? '，NEW' : '') + '）',
      (v) => `Latest research report ${v.label} (${v.ago === 0 ? 'today' : v.ago === 1 ? '1 day ago' : v.ago + ' days ago'}` + (v.isNew ? ', NEW' : '') + ')'],
    'sig.researchNone': ['研究：還沒有報告', 'Research: no reports yet'],
    'sig.notice': [(v) => `最新決策 ${v.latest}` + (v.label ? `（${v.label}）` : '') + (v.count ? `，共 ${v.count} 則` : ''),
      (v) => `Latest decision ${v.latest}` + (v.label ? ` (${v.label})` : '') + (v.count ? `, ${v.count} total` : '')],
    'sig.noticeNone': ['決策紀錄：讀不到', 'Decision log: unreadable'],

    // ---------- board.js（下一步） ----------
    'board.today': ['今天', 'today'],
    'board.yesterday': ['昨天', 'yesterday'],
    'board.ago': [(v) => `${v.d} 天前`, (v) => `${v.d} days ago`],
    'board.noProgress': ['讀不到進度', 'no progress info'],
    'board.byStatus': ['（看 STATUS 更新日）', ' (by STATUS date)'],
    'board.byMtime': ['（看資料夾修改時間）', ' (by folder date)'],
    'board.frozen': ['❄️ 冷凍', '❄️ Frozen'],
    'board.pinned': ['📌 釘在桌上', '📌 Pinned to desk'],
    'board.stale': ['STATUS 可能過期', 'STATUS may be stale'],
    'board.obstacle': ['⚠️ 有卡點', '⚠️ Obstacle'],
    'board.you': ['等你', 'Needs you'],
    'board.blocked': ['卡在：', 'Blocked: '],
    'board.obstacleText': ['卡點：', 'Obstacle: '],
    'board.progress': ['現在進展', 'Progress'],
    'board.missing': ['還缺什麼', 'Still missing'],
    'board.commits': ['最後的 commit', 'Latest commits'],
    'board.privNote': ['私密部門：只帶下一步與卡在，不帶進展與 commit 訊息。', 'Private department: only the next step and blocker are shown.'],
    'board.noStatusNote': ['這個資料夾裡沒有 STATUS.md，所以辦公室不知道它的下一步。你不用特別做什麼；想讓這裡顯示進度，下次在它的頻道說「收工前建一份 STATUS.md」就好（複製交接時已經幫你寫進去了）。',
      'This folder has no STATUS.md, so the office can’t see its next step. The copied handoff asks the next session to create one.'],
    'board.statusFrom': [(v) => `進度讀自上一層資料夾共用的 STATUS.md（${v.from}）。`, (v) => `Progress comes from the parent folder’s shared STATUS.md (${v.from}).`],
    'board.ask': ['這次要它做什麼？（可以不填）', 'What should it do this time? (optional)'],
    'board.askPh': ['例如：把首頁圖片壓到 1 MB 以內', 'e.g. Get the home page images under 1 MB'],
    'board.copyHandoff': ['📋 複製，貼到新頻道', '📋 Copy handoff for a new session'],
    'board.copyPath': ['📂 複製路徑', '📂 Copy path'],
    'board.toDesk': ['🗄️→🪑 搬回桌上', '🗄️→🪑 Back to a desk'],
    'board.toWarehouse': ['📦 放回倉庫', '📦 Back to the warehouse'],
    'board.copyNote': ['Ctrl＋Enter 也可以複製。複製後開一個新頻道（資料夾選上面這個），貼上就開始。', 'Ctrl+Enter copies too. Start a new session in the folder above and paste.'],
    'board.groupCount': [(v) => `${v.title}（${v.n}）`, (v) => `${v.title} (${v.n})`],
    'board.fWarehouse': ['📦 倉庫', '📦 Warehouse'],
    'board.fYou': ['✉ 等你', '✉ Needs you'],
    'board.whatYou': [(v) => `卡點在等你的專案：${v.n} 個`, (v) => `Projects waiting on you: ${v.n}`],
    'board.whatWarehouse': [(v) => `倉庫裡的專案：${v.n} 個`, (v) => `Projects in the warehouse: ${v.n}`],
    'board.whatDept': [(v) => `${v.name} 的專案：${v.n} 個`, (v) => `${v.name} projects: ${v.n}`],
    'board.extraList': [(v) => `人生辦公室的待辦清單上另外還有 ${v.n} 件等你（不屬於任何專案，到人生辦公室頻道看）`, (v) => `Plus ${v.n} more on the office to-do list (not tied to a project)`],
    'board.filtering': ['🔎 篩選中：', '🔎 Filtered: '],
    'board.clear': ['✕ 取消篩選', '✕ Clear filter'],
    'board.moved': [(v) => `📦 這週搬進倉庫：<b>${v.name}</b>（${v.days} 天沒動）`, (v) => `📦 Moved to the warehouse this week: <b>${v.name}</b> (idle ${v.days} days)`],
    'board.movedBack': ['搬回桌上', 'Back to a desk'],
    'board.whTitle': [(v) => `倉庫（${v.n} 天以上沒動・冷凍）`, (v) => `Warehouse (idle ${v.n}+ days · frozen)`],
    'board.gStuck': ['卡住了', 'Stuck'],
    'board.gActive': ['進行中', 'In progress'],
    'board.gNone': ['辦公室讀不到進度的（資料夾裡沒有 STATUS.md，不影響你工作）', 'No progress info (no STATUS.md in the folder)'],
    'board.listSep': ['、', ', '],
    'board.hiddenPriv': [(v) => `🔒 ${v.depts} 有 ${v.n} 個專案收起來了`, (v) => `🔒 ${v.n} ${v.n === 1 ? 'project' : 'projects'} hidden in ${v.depts}`],
    'board.emptyWarehouse': ['倉庫是空的', 'The warehouse is empty'],
    'board.emptyYou': ['沒有卡在等你的專案', 'No projects are waiting on you'],
    'board.emptyDept': ['這個部門沒有登記的專案', 'No projects in this department'],
    'board.empty': ['沒有登記的專案', 'No projects yet'],
    'board.sumYou': [(v) => `等你 ${v.n}`, (v) => `Needs you ${v.n}`],
    'board.sumStuck': [(v) => `卡住 ${v.n}`, (v) => `Stuck ${v.n}`],
    'board.sumStale': [(v) => `可能過期 ${v.n}`, (v) => `Stale ${v.n}`],
    'board.sumWarehouse': [(v) => `倉庫 ${v.n}`, (v) => `Warehouse ${v.n}`],
    'board.sumStress': [(v) => `壓力測試 +${v.n}`, (v) => `Stress test +${v.n}`],
    'board.sumRead': [(v) => `讀取於 ${v.time}`, (v) => `Read ${v.time}`],
    'board.sumDemo': ['示範資料', 'Demo data'],
    'board.copied': [(v) => `已複製${v.what}`, (v) => `Copied ${v.what}`],
    'board.whatHandoffAsk': ['交接＋這次要做的事', 'handoff + request'],
    'board.whatHandoff': ['交接', 'handoff'],
    'board.whatPath': ['路徑', 'path'],
    'board.pinOn': [(v) => `「${v.name}」搬回桌上，重新排桌子…`, (v) => `“${v.name}” is back on a desk. Rearranging…`],
    'board.pinOff': [(v) => `「${v.name}」放回倉庫，重新排桌子…`, (v) => `“${v.name}” moved to the warehouse. Rearranging…`],
    // 複製交接
    'handoff.title': [(v) => `接手專案：${v.name}`, (v) => `Take over project: ${v.name}`],
    'handoff.ask': [(v) => `這次要做：${v.ask}`, (v) => `This time: ${v.ask}`],
    'handoff.folder': [(v) => `資料夾：${v.path}`, (v) => `Folder: ${v.path}`],
    'handoff.read': ['先讀這個資料夾的 CLAUDE.md（有 PROJECT.md 也讀）和 STATUS.md，對照 git log 確認 STATUS 沒過期，再開始。',
      'First read this folder’s CLAUDE.md (and PROJECT.md if present) and STATUS.md, and check git log to make sure STATUS isn’t stale before you start.'],
    'handoff.updated': [(v) => `STATUS 更新：${v.updated}` + (v.stale ? `（⚠️ 比最後一個 commit 舊 ${v.stale} 天，可能過期）` : ''),
      (v) => `STATUS updated: ${v.updated}` + (v.stale ? ` (⚠️ ${v.stale} days older than the last commit, may be stale)` : '')],
    'handoff.lastCommit': [(v) => `最後 commit：${v.date}` + (v.commits ? `——${v.commits}` : ''), (v) => `Last commit: ${v.date}` + (v.commits ? ` — ${v.commits}` : '')],
    'handoff.commitSep': ['／', ' / '],
    'handoff.progress': [(v) => `現在進展：${v.text}`, (v) => `Progress: ${v.text}`],
    'handoff.next': [(v) => `下一步：${v.text}`, (v) => `Next step: ${v.text}`],
    'handoff.blocked': [(v) => `卡在：${v.text || '無'}`, (v) => `Blocked: ${v.text || 'nothing'}`],
    'handoff.missing': [(v) => '還缺什麼：' + v.list.join('；'), (v) => 'Still missing: ' + v.list.join('; ')],
    'handoff.noStatus': ['（這個資料夾還沒有 STATUS.md：收工前照人生辦公室的六欄格式建一份，辦公室之後就讀得到它的下一步。）',
      '(This folder has no STATUS.md yet: before wrapping up, create one in the office’s six-field format so the office can read its next step.)'],
    'handoff.wrap': ['收工前照這個專案的規則更新 STATUS.md 並 commit。', 'Before wrapping up, update STATUS.md and commit, following this project’s rules.'],

    // ---------- sheets.js ----------
    'sheets.you': [(v) => `等你 ${v.n} 件`, (v) => `${v.n} waiting on you`],
    'sheets.alerts': [(v) => `${v.n} 個需要注意`, (v) => `${v.n} need attention`],

    // ---------- looks.js（換造型） ----------
    'looks.body.Rogue': ['長髮臉', 'Long-hair face'], 'looks.bodyD.Rogue': ['棕色長髮・圓眼', 'Brown hair · round eyes'],
    'looks.body.Mage': ['短髮臉', 'Short-hair face'], 'looks.bodyD.Mage': ['黑色短髮', 'Black short hair'],
    'looks.body.Knight': ['金髮臉', 'Blond face'], 'looks.bodyD.Knight': ['金色短髮', 'Blond short hair'],
    'looks.body.Barbarian': ['鬍子臉', 'Beard face'], 'looks.bodyD.Barbarian': ['光頭大鬍子', 'Bald, big beard'],
    'looks.style.orig': ['原本', 'Original'], 'looks.style.long': ['長直髮', 'Long'], 'looks.style.ponytail': ['馬尾', 'Ponytail'],
    'looks.style.twin': ['雙馬尾', 'Pigtails'], 'looks.style.bun': ['包包頭', 'Bun'], 'looks.style.bob': ['鮑伯頭', 'Bob'],
    'looks.hair.orig': ['原色', 'Orig.'], 'looks.hair.231b1f': ['黑', 'Black'], 'looks.hair.4f3326': ['深棕', 'Brown'], 'looks.hair.8e4a2c': ['栗色', 'Auburn'],
    'looks.hair.a9553a': ['赤褐', 'Rust'], 'looks.hair.dcab5f': ['蜂蜜金', 'Honey'], 'looks.hair.d9a3b4': ['粉灰', 'Rose'], 'looks.hair.b9b4ad': ['銀灰', 'Silver'],
    'looks.shirt.orig': ['預設深藍', 'Navy'], 'looks.shirt.f0ece4': ['白', 'White'], 'looks.shirt.3a3f48': ['炭灰', 'Gray'], 'looks.shirt.5b8def': ['藍', 'Blue'],
    'looks.shirt.4fa57e': ['綠', 'Green'], 'looks.shirt.e8687f': ['粉紅', 'Pink'], 'looks.shirt.f5c83a': ['黃', 'Yellow'], 'looks.shirt.9a7ee0': ['紫', 'Purple'],
    'looks.acc.glasses': ['眼鏡', 'Glasses'], 'looks.acc.headset': ['耳麥', 'Headset'], 'looks.acc.headphones': ['耳機', 'Headphones'], 'looks.acc.cap': ['鴨舌帽', 'Cap'],
    'looks.acc.camera': ['相機', 'Camera'], 'looks.acc.badge': ['識別證', 'ID badge'], 'looks.acc.ribbon': ['髮夾／蝴蝶結', 'Hair bow'],
    'looks.custom': ['改過', 'Customized'],
    'looks.gender': ['性別', 'Gender'], 'looks.female': ['女生', 'Female'], 'looks.male': ['男生', 'Male'],
    'looks.secBody': ['身體', 'Body'], 'looks.secStyle': ['髮型', 'Hairstyle'], 'looks.maleOnly': ['男生只有原本的短髮', 'male: original short hair only'],
    'looks.secHair': ['髮色', 'Hair color'], 'looks.secAcc': ['配件', 'Accessories'], 'looks.accMulti': ['可以選好幾個', 'pick any'], 'looks.secShirt': ['上衣顏色', 'Shirt color'],
    'looks.nickAway': ['Nick 現在不在辦公室（下班或週末），回來時就是這個樣子。', 'Nick is out of the office right now; this is how he’ll look when he’s back.'],
    'looks.nickHint': ['改了馬上換上；只存在這台瀏覽器。', 'Changes apply instantly and are saved only in this browser.'],
    'looks.deptHint': [(v) => `${v.name}的上衣是部門色（每天深淺不太一樣），這裡不改。`, (v) => `${v.name} wears the department color (the shade varies daily), so the shirt stays.`],
    'looks.awayF': ['（她現在不在辦公室）', ' (She’s out of the office right now.)'],
    'looks.awayM': ['（他現在不在辦公室）', ' (He’s out of the office right now.)'],

    // ---------- director.js ----------
    'loc.pre': ['今天在 ', 'Today in '],
    'loc.sep': ['，', ', '],
    'loc.local': [(v) => `當地 ${v.time}`, (v) => `Local ${v.time}`],
    'loc.preview': ['（預覽）', ' (preview)'],
    'guest.cap': ['送信員', 'Courier'],
    'guest.glasses': ['研究員', 'Researcher'],
    'log.scan': [(v) => `08:00 送信員推車進來，發了 ${v.n} 份巡檢報告`, (v) => `08:00 The courier delivered ${v.n} scan reports`],
    'log.research': ['研究員抱著書進來，到白板寫研究摘要', 'The researcher is writing a summary on the whiteboard'],
    'log.commitsToday': [(v) => `${v.name} 今天有 ${v.n} 次 commit`, (v) => `${v.name}: ${v.n} ${v.n === 1 ? 'commit' : 'commits'} today`],
    'log.commit': [(v) => `${v.name} 有新的 commit：${v.project}`, (v) => `${v.name} committed to ${v.project}`],
    'log.sampleItem': ['範例事項', 'Sample item'],
    'log.addWaiting': [(v) => `${v.name} 有事要等你處理，去你門口排隊`, (v) => `${v.name} needs you and is lining up at your door`],
    'log.handle': [(v) => `你處理完 ${v.name} 的事，它回座位了`, (v) => `You handled ${v.name}’s request; back to the desk`],
    'log.board': ['開董事會：全員走進會議室', 'Board meeting: everyone heads to the meeting room'],
    'log.cycle': [(v) => `${v.name} 燈號改成 ${v.icon}`, (v) => `${v.name} status is now ${v.icon}`],
    'log.boardEnd': ['董事會結束，大家回座位', 'Board meeting over, back to the desks'],
    'status.ok': ['正常', 'OK'], 'status.warn': ['注意', 'Watch'], 'status.alert': ['出狀況', 'Issue'],
    'hud.noProjects': ['沒有掛專案', 'No projects'],
    'hud.desks': [(v) => `${v.n} 張桌子`, (v) => `${v.n} ${v.n === 1 ? 'desk' : 'desks'}`],
    'hud.noActive': ['桌上沒有進行中的', 'Nothing active'],
    'hud.warehouse': [(v) => `倉庫 ${v.n}`, (v) => `Warehouse ${v.n}`],
    'hud.stuck': [(v) => `卡住 ${v.n}`, (v) => `Stuck ${v.n}`],
    'hud.commitsToday': [(v) => `今天 ${v.n} 個 commit`, (v) => `${v.n} ${v.n === 1 ? 'commit' : 'commits'} today`],
    'hud.noCommits': ['今天沒有 commit', 'No commits today'],
    'hud.readAt': [(v) => `資料讀取於 ${v.time}・要更新就再開一次 open-real.cmd`, (v) => `Data read ${v.time} · run open-real.cmd again to refresh`],
    'hud.demo': ['示範資料：專案、燈號、commit 都是假的', 'Demo data: every project, status and commit here is fictional'],
    'tip.person': [(v) => `${v.name}：點一下換造型`, (v) => `${v.name}: click to change look`],
    'badge.rack': [(v) => `🔴 排程 ${v.n}`, (v) => `🔴 Jobs ${v.n}`],
    'sigbar.rack': [(v) => `排程 ${v.icons}`, (v) => `Jobs ${v.icons}`],
    'sigbar.mail': [(v) => `等你 ${v.n}`, (v) => `Needs you ${v.n}`],
    'sigbar.ideas': [(v) => `點子 ${v.n}`, (v) => `Ideas ${v.n}`],
    'sigbar.notice': [(v) => `決策 ${v.id}`, (v) => `Decision ${v.id}`],
    'act.type': ['專心打字', 'Typing away'], 'act.walk': ['走動中', 'Walking'], 'act.coffee': ['在茶水間倒咖啡', 'Getting coffee'],
    'act.chat': ['跟同事聊天', 'Chatting with a colleague'], 'act.sleep': ['趴在桌上睡著了', 'Asleep at the desk'], 'act.scratch': ['抓頭煩惱中', 'Scratching head'],
    'act.worry': ['緊張地來回踱步', 'Pacing nervously'], 'act.queue': ['在你門口排隊等你', 'Waiting at your door'], 'act.sit': ['開會中', 'In a meeting'],
    'act.cheer': ['剛 commit，開心跳起來', 'Just committed, cheering'], 'act.stretch': ['伸懶腰', 'Stretching'], 'act.wave': ['跟排隊的人揮手', 'Waving to the line'],
    'act.idle': ['待命', 'Standing by'], 'act.drop': ['發報告', 'Delivering reports'], 'act.write': ['寫白板', 'Writing on the whiteboard'],
    'act.weekend': ['週末休息', 'Weekend off'], 'act.off': ['下班了', 'Off for the day'], 'act.leaving': ['下班離開中', 'Heading home'],
    'act.outside': ['在外面走動', 'Walking outside'], 'act.overtime': ['加班中', 'Working late'],
    'act.project': [(v) => '・' + v.name, (v) => ' · ' + v.name],
    'act.idleDays': [(v) => `（${v.n} 天沒動）`, (v) => ` (idle ${v.n} days)`],
    'screen.title': ['辦公室現在在做什麼', 'What the office is doing now'],
    'screen.sample': ['示範資料', 'DEMO DATA'],
    'screen.real': ['真實資料', 'REAL DATA'],
    'screen.more': [(v) => `還有 ${v.n} 個部門（看「今天」面板）`, (v) => `+${v.n} more departments (see Today)`],
    'screen.open': ['辦公室開門了', 'The office is open'],
    'err.models': ['角色模型載入失敗：', 'Character models failed to load: '],
    'err.noKaykit': ['沒有 KayKit 資料（先跑 python build.py）', 'KayKit data missing (run python build.py first)'],

    // ---------- world.js（辦公室裡畫出來的字） ----------
    'world.private': ['🔒 私密', '🔒 Private'],
    'world.rack': ['排程', 'JOBS'],
    'world.latestDecision': ['最新決策', 'Latest decision'],
    'world.decisionCount': [(v) => `共 ${v.n} 則`, (v) => `${v.n} total`],
    'world.newResearch': [(v) => `新研究 ${v.label}`, (v) => `New research ${v.label}`],
    'world.noResearch': ['研究：還沒有報告', 'No research yet'],
    'world.warehouseN': [(v) => `📦 倉庫 ${v.n}`, (v) => `📦 Warehouse ${v.n}`],
    'zone.board': ['會議室', 'Meeting room'], 'zone.pantry': ['茶水間', 'Pantry'], 'zone.lounge': ['休息區', 'Lounge'], 'zone.warehouse': ['📦 倉庫', '📦 Warehouse'],
    'zone.annex': [(v) => `分館 ${v.n}`, (v) => `Annex ${v.n}`],

    // ---------- places.js ----------
    'wx.clear': ['晴', 'Clear'], 'wx.clear.night': ['晴朗的夜', 'Clear night'], 'wx.cloudy': ['多雲', 'Cloudy'], 'wx.rain': ['下雨', 'Rain'],
    'wx.snow': ['下雪', 'Snow'], 'wx.fog': ['起霧', 'Fog'], 'wx.aurora': ['晴，入夜有極光', 'Clear, aurora after dark'], 'wx.aurora.night': ['極光', 'Aurora'],
    'wx.sand': ['沙塵', 'Dust'], 'wx.petals': ['櫻吹雪', 'Blossom shower'],
    'place.tokyo': ['東京', 'Tokyo'], 'country.tokyo': ['日本', 'Japan'],
    'place.kyoto': ['京都', 'Kyoto'], 'country.kyoto': ['日本', 'Japan'],
    'place.paris': ['巴黎', 'Paris'], 'country.paris': ['法國', 'France'],
    'place.newyork': ['紐約', 'New York'], 'country.newyork': ['美國', 'USA'],
    'place.reykjavik': ['雷克雅維克', 'Reykjavík'], 'country.reykjavik': ['冰島', 'Iceland'],
    'place.sahara': ['撒哈拉', 'Sahara'], 'country.sahara': ['摩洛哥', 'Morocco'],
    'place.santorini': ['聖托里尼', 'Santorini'], 'country.santorini': ['希臘', 'Greece'],
    'place.alps': ['采爾馬特', 'Zermatt'], 'country.alps': ['瑞士', 'Switzerland'],
    'place.sydney': ['雪梨', 'Sydney'], 'country.sydney': ['澳洲', 'Australia'],
    'place.bali': ['峇里島', 'Bali'], 'country.bali': ['印尼', 'Indonesia'],
    'place.rio': ['里約熱內盧', 'Rio de Janeiro'], 'country.rio': ['巴西', 'Brazil'],

    // ---------- intro.js（作品集版首次造訪說明卡；只有英文版會出現，中文欄備用） ----------
    'intro.kicker': ['AGENT OFFICE · 示範', 'AGENT OFFICE · DEMO'],
    'intro.title': ['Nick 的 AI 辦公室，即時畫出來', 'A live view of Nick’s AI office'],
    'intro.body': ['每張桌子是一個專案，進度讀自它的 STATUS.md；每個人是一個部門 agent；外面的城市每天換一個。',
      'Each desk is a project, read from its STATUS.md. Each person is a department agent, and the city outside changes every day.'],
    'intro.fiction': ['這裡的資料全部是虛構的。', 'All data here is fictional.'],
    'intro.howLabel': ['怎麼玩', 'How to use'],
    'intro.how': ['點一個部門或桌子、打開「下一步」、試試「換造型」。', 'Click a department or a person, open Next Steps, or try Change look.'],
    'intro.go': ['開始逛', 'Explore the office'],
    'intro.close': ['關閉說明', 'Close intro'],
    'intro.about': ['關於這個示範', 'About this demo'],
  };

  function t(key, vars) {
    const e = X[key];
    if (!e) return key;
    const v = en && e[1] != null ? e[1] : e[0];
    if (typeof v === 'function') return v(vars || {});
    return vars ? String(v).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : v;
  }
  const has = (key) => Object.prototype.hasOwnProperty.call(X, key);

  // 英文時把 index.html 的靜態字換掉（中文不動 DOM：HTML 裡本來就是中文）
  function apply(root) {
    if (!en) return;
    const R = root || document;
    R.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    R.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    R.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
    R.querySelectorAll('[data-i18n-title]').forEach((el) => { el.setAttribute('title', t(el.dataset.i18nTitle)); });
  }

  // 畫在 canvas 上的字型：英文用 Familjen Grotesk（頁面已載入），中文照原本
  const FONT = en ? '"Familjen Grotesk","Noto Sans TC","Microsoft JhengHei",sans-serif' : '"Noto Sans TC","Microsoft JhengHei",sans-serif';

  window.I18N = { lang, en, t, has, apply, FONT };
  if (en) {
    document.documentElement.lang = 'en';
    const S = window.OFFICE_STATE || {};
    const badge = document.querySelector('[data-i18n="html.badge.sample"]');
    if (badge && S.source === 'real') badge.dataset.i18n = 'html.badge.real';
    apply();
  }
})();
