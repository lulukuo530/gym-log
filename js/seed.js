// The 8 sessions from the original artifact, written the way you'd type them in quick entry.
export const SEED = [
{date:"2026-12-08",items:[["bike","3 分鐘\n50→60 RPM"],["lunge","1 × 8"],["scappush","2 × 12"],["sidepcable","15/25 KG\n2 × 12"],
 ["bs","BB 30 KG 1 × 10\n40 KG 1 × 5"],["swingcrab","Swing 20 KG 1 × 20\n螃蟹走 12 KG 2 × 20"],
 ["chin","橘 + 藍綠\n3 × 8\n最後一組補"],["cablepull","15 KG\n3 × 12"],["declpush","橘色 1 × 15\n黃色 2 × 15"]]},
{date:"2026-11-17",items:[["bike","3 分鐘\n50→60 RPM"],["lunge","1 × 8"],["hip90s","1 × 10\n後腳放滾筒 2 × 10"],["cope2","1.25 KG\n2 × 8"],
 ["pausedl","50 KG 1 × 8\n70 KG 1 × 3"],["dl","80 / 90 / 95 KG\n3 組 × 5 / 5 / 3"],["ohp","Air\n3 × 10"],
 ["lpd","窄距 50 / 60 / 60 KG\n3 組 × 12 / 10 / 10"],["facepull","寬距 10 KG\n3 × 12"],["swing","20 KG\n3 × 20"],["clean","4 / 8 KG\n2 × 12"]]},
{date:"2026-11-10",items:[["bike","3 分鐘\n50→60 RPM"],["lunge","1 × 8"],["sidesq2","2 × 20"],["supy","1 × 12"],["supext","1 × 12"],
 ["bs","SSB Air 1 × 8\n50 KG 3 組 × 5 / 5 / 5+3\n箱上 6 格"],["smithlunge","40 KG 1 × 10\n50 KG 2 × 8"],["bp","Air 1 × 12\n30 KG 2 × 8"],
 ["invrow","9 格\n3 × 12"],["swing","12 KG\n3 × 20"],["swingcrab","8 KG\n1 組"]]},
{date:"2026-11-03",items:[["bike","3 分鐘\n50→60 RPM"],["lunge","1 × 8"],["crab","20 + 30 LB\n3 組"],["morgan","藥球 5 KG · Air 1 × 12\n8 KG 1 × 12"],
 ["pausedl","30 / 40 KG\n2 組 × 8 / 5"],["dl","60 / 80 / 90 KG\n3 組 × 5 / 5 / 4"],["pullover","5 KG\n3 × 10"],
 ["chin","黃 / 橘 / 橘 + 藍綠\n3 × 6"],["ctrow","40 KG\n3 × 12"],["swing","12 / 20 KG\n2 × 20"],["swing1","10 KG\n2 × 10"]]},
{date:"2026-10-27",items:[["bike","3 分鐘\n50→60 RPM"],["lunge","1 × 8"],["morgan","教學\n2 × 10"],
 ["bs","SSB + 握把\n教學 Air 1 × 10\n50 KG 1 × 10\n60 KG 2 × 8"],["ballplank","4 組 × 40 秒"],["rfess","SSB + 握把 Air\n3 × 8"],
 ["clappush","5 格\n3 × 15"],["bbrow","木棍動作控制 1 × 12\n技術槓 Air 2 × 10"]]},
{date:"2026-10-20",items:[["bike","3 分鐘\n50→60 RPM"],["foam","1 組"],["openbook","5 KG\n2 × 8"],["extrot","2 × 12"],["wallslide","2 × 15"],
 ["scappull","3 × 8"],["pushplus","2 × 10"],["benchy","0.5 / 0.5 KG\n2 × 12"],["dog","橘色彈力帶\n2 × 12"],["crab","30 LB\n3 組"],
 ["swing","12 KG\n1 × 20"],["swing1","8 KG\n1 × 20"],["swingalt","8 KG\n1 × 20"]]},
{date:"2026-10-12",items:[["bike","3 分鐘\n50→60 RPM"],["lunge","1 × 8"],["hip90","2 × 10"],["cope","2 × 10"],["bandhip","橘色彈力帶\n2 × 20"],
 ["swing","10 / 12 KG\n2 × 20"],["swing1","8 KG\n2 × 10"],["snatch","6 / 10 KG\n2 × 12"],["chin","綠色彈力帶\n3 × 5 補"],["row","4 KG\n3 × 8"]]},
{date:"2026-10-05",items:[["bike","3 分鐘\n50→60 RPM"],["lunge","1 × 8"],["sidep","2 × 12"],["sidesq","2 × 20"],["dl","40 KG\n3 × 10"],
 ["sqj","3 × 10"],["dog","橘色彈力帶\n3 × 10"],["mine","Air\n3 × 8"],["dead","3 × 10"]]}
];

// Sessions added after the first release. Each is imported once, by id, so a phone that
// already has data gets it on next open; deleting it afterwards keeps it deleted.
export const ADDED = [
{id:"add-2026-12-15",date:"2026-12-15",items:[["bike","3min.\n55→65RPM 不太行"],["lunge","S1R8"],["crawl","S2R6"],["hipair","S2R8"],
 ["hipflexohp","S2R8"],["pausedl","50KG S1R5"],["dl","80KG S1R3\n100KG S3R2/3/0"],["smithrdlrow","Air S3R12"],
 ["lpdw","60/55KG S3R10/12/12"],["stepup","Air S3R6"]]}
];
