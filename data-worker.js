/**
 * Premier League data Worker v4.1
 *
 * Endpoints:
 *   GET /health        Worker health/version
 *   GET /api/table     Current season standings, completed results, cards and goals
 *   GET /api/scorers   Top six goalscorers, assists and bookings, plus each club's top scorer
 *   GET /api/news      Ten ranked Premier League news stories, plus more stories for club filters
 *   GET /api/fixtures  Upcoming Premier League fixtures
 *   GET /api/live      Today's matches with live scores
 *   GET /api/cups      Champions League, Europa League or FA Cup (?c=ucl, uel or fac)
 *   GET /api/sources   Quick check of every data source (main and backup)
 *
 * No API key is required. The worker is read-only and returns public football data.
 * The season and its 20 clubs are worked out automatically (from FPL), so no edits are
 * needed for a new season. Each kind of football data has backup sources:
 *   Results/table: Open-Matchday CSV -> Fantasy Premier League fixtures -> football-data.co.uk CSV
 *                  (ESPN, then FPL, fill in recent results the chosen source has not added yet)
 *   Cards/goals:   ESPN match events -> FPL fixture stats (names, no minutes) -> results-source totals
 *   Top scorers:   Fantasy Premier League -> ESPN league statistics
 *   Fixtures:      Fantasy Premier League -> ESPN scoreboard (next two weeks)
 *   Club crests:   FPL club codes -> built-in club codes
 * Champions League, Europa League and FA Cup information comes from ESPN only.
 * News comes from ESPN, BBC Sport and The Guardian. These public feeds are external
 * dependencies and can change without notice; the page keeps a validated snapshot.
 */

const VERSION = "4.1.0";
// The season is worked out on each request (see seasonContext), so a new season needs no edits.
// 2026/27 is the season this version was written in; its built-in club list is only a backup.
const BUILT_IN_SEASON = "2026-27";
const openMatchdayUrl = code => `https://raw.githubusercontent.com/oladeeayo/open-matchday/master/data/ENG_1_premier-league/results_${code}.csv`;
const FPL_URL = "https://fantasy.premierleague.com/api/bootstrap-static/";
const ESPN_SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard";
const ESPN_NEWS_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news";
// Backup sources for football data (see the header).
const FPL_FIXTURES_URL = "https://fantasy.premierleague.com/api/fixtures/";
const footballDataUrl = code => `https://football-data.co.uk/mmz4281/${code}/E0.csv`;
const ESPN_STATS_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/statistics";
// FPL numbers its clubs 1-20 alphabetically by its own club names each season. These are the
// 2026/27 numbers, used only in 2026/27 if FPL's own club list cannot be fetched at the same time.
const FPL_TEAM_IDS_FALLBACK = {1:"Arsenal",2:"Aston Villa",3:"Bournemouth",4:"Brentford",5:"Brighton",6:"Chelsea",7:"Coventry City",8:"Crystal Palace",9:"Everton",10:"Fulham",11:"Hull City",12:"Ipswich Town",13:"Leeds United",14:"Liverpool",15:"Manchester City",16:"Manchester United",17:"Newcastle United",18:"Nottingham Forest",19:"Tottenham Hotspur",20:"Sunderland"};
// The results CSV is updated in batches and can be a day or more behind. Completed
// matches that ESPN already has, but the CSV does not, are added from ESPN. The scan
// starts a few days before the CSV's latest result and is capped to stay inside the
// free-plan subrequest limit.
const RESULT_GAP_LOOKBACK_DAYS = 3;
const MAX_RESULT_SCAN_DAYS = 10;
const OPENVERSE_IMAGES_URL = "https://api.openverse.org/v1/images/";
// Clubs the data sources may name: canonical name, display name, short code, Premier League
// crest code and other names the sources use. Each season's 20 clubs come from FPL; this list
// is the backup and covers clubs likely to be promoted. A club not listed here still works,
// under the name the sources give it (crest code 0 means the page shows initials instead).
const KNOWN_CLUBS = [
  ["Arsenal","Arsenal","ARS",3,[]],
  ["Aston Villa","Aston Villa","AVL",7,[]],
  ["Birmingham City","Birmingham","BIR",0,["Birmingham"]],
  ["Blackburn Rovers","Blackburn","BLB",0,["Blackburn"]],
  ["Bournemouth","Bournemouth","BOU",91,["AFC Bournemouth"]],
  ["Brentford","Brentford","BRE",94,[]],
  ["Brighton","Brighton","BHA",36,["Brighton & Hove Albion","Brighton and Hove Albion"]],
  ["Bristol City","Bristol City","BRC",0,[]],
  ["Burnley","Burnley","BUR",90,[]],
  ["Cardiff City","Cardiff","CAR",97,["Cardiff"]],
  ["Charlton Athletic","Charlton","CHA",0,["Charlton"]],
  ["Chelsea","Chelsea","CHE",8,[]],
  ["Coventry City","Coventry","COV",9,["Coventry"]],
  ["Crystal Palace","Palace","CRY",31,[]],
  ["Derby County","Derby","DER",0,["Derby"]],
  ["Everton","Everton","EVE",11,[]],
  ["Fulham","Fulham","FUL",54,[]],
  ["Huddersfield Town","Huddersfield","HUD",38,["Huddersfield"]],
  ["Hull City","Hull","HUL",88,["Hull"]],
  ["Ipswich Town","Ipswich Town","IPS",40,["Ipswich"]],
  ["Leeds United","Leeds","LEE",2,["Leeds"]],
  ["Leicester City","Leicester","LEI",13,["Leicester"]],
  ["Liverpool","Liverpool","LIV",14,[]],
  ["Luton Town","Luton","LUT",102,["Luton"]],
  ["Manchester City","Man City","MCI",43,["Man City"]],
  ["Manchester United","Man Utd","MUN",1,["Man Utd","Man United","Manchester Utd"]],
  ["Middlesbrough","Middlesbrough","MID",25,["Boro"]],
  ["Millwall","Millwall","MIL",0,[]],
  ["Newcastle United","Newcastle","NEW",4,["Newcastle"]],
  ["Norwich City","Norwich","NOR",45,["Norwich"]],
  ["Nottingham Forest","Nottm Forest","NFO",17,["Nott'm Forest","Nottm Forest"]],
  ["Oxford United","Oxford","OXF",0,["Oxford"]],
  ["Plymouth Argyle","Plymouth","PLY",0,["Plymouth"]],
  ["Portsmouth","Portsmouth","POR",0,[]],
  ["Preston North End","Preston","PNE",0,["Preston"]],
  ["Queens Park Rangers","QPR","QPR",0,["QPR"]],
  ["Sheffield United","Sheffield Utd","SHU",49,["Sheffield Utd","Sheff Utd"]],
  ["Sheffield Wednesday","Sheffield Wed","SHW",0,["Sheffield Weds","Sheff Wed","Sheffield Wed"]],
  ["Southampton","Southampton","SOU",20,[]],
  ["Stoke City","Stoke","STK",110,["Stoke"]],
  ["Sunderland","Sunderland","SUN",56,[]],
  ["Swansea City","Swansea","SWA",80,["Swansea"]],
  ["Tottenham Hotspur","Tottenham","TOT",6,["Tottenham","Spurs"]],
  ["Watford","Watford","WAT",57,[]],
  ["West Bromwich Albion","West Brom","WBA",35,["West Brom"]],
  ["West Ham United","West Ham","WHU",21,["West Ham"]],
  ["Wolverhampton Wanderers","Wolves","WOL",39,["Wolves"]],
  ["Wrexham","Wrexham","WRE",0,[]]
].map(([name,display,short,badge,aliases])=>({name,display,short,badge,aliases}));
const CLUB_LOOKUP = new Map();
for(const club of KNOWN_CLUBS)for(const alias of [club.name,club.display,...club.aliases])CLUB_LOOKUP.set(alias.toLowerCase(),club.name);
// The 2026/27 clubs, used only if FPL's club list is unavailable during 2026/27.
const BUILT_IN_CLUBS = ["Arsenal","Aston Villa","Bournemouth","Brentford","Brighton","Chelsea","Coventry City","Crystal Palace","Everton","Fulham","Hull City","Ipswich Town","Leeds United","Liverpool","Manchester City","Manchester United","Newcastle United","Nottingham Forest","Sunderland","Tottenham Hotspur"];
const CLUB_TERMS = [
  "premier league","arsenal","aston villa","bournemouth","brentford","brighton","chelsea",
  "coventry","crystal palace","everton","fulham","hull city","ipswich","leeds","liverpool",
  "manchester city","man city","manchester united","man utd","newcastle","nottingham forest",
  "sunderland","tottenham","spurs"
];
const NEWS_FEEDS = [
  {url:"https://feeds.bbci.co.uk/sport/football/premier-league/rss.xml",publisher:"BBC Sport",weight:10},
  {url:"https://www.theguardian.com/football/premierleague/rss",publisher:"The Guardian",weight:9}
];
// Curated club photos (TheSportsDB fan art, verified 27 Nov 2026). These are the
// guaranteed topic-related fallback: no runtime request is needed to choose them.
const CLUB_PHOTOS = {"Arsenal":{"stadium":"Emirates Stadium","photos":["https://r2.thesportsdb.com/images/media/team/fanart/ouqjzl1769332470.jpg","https://r2.thesportsdb.com/images/media/team/fanart/db23ct1769332477.jpg","https://r2.thesportsdb.com/images/media/team/fanart/k3r9od1769332483.jpg","https://r2.thesportsdb.com/images/media/team/fanart/2uvo8p1731313907.jpg"]},"Aston Villa":{"stadium":"Villa Park","photos":["https://r2.thesportsdb.com/images/media/team/fanart/p8xxwp1731826441.jpg","https://r2.thesportsdb.com/images/media/team/fanart/ywquwr1421747828.jpg","https://r2.thesportsdb.com/images/media/team/fanart/cal7fg1485707947.jpg","https://r2.thesportsdb.com/images/media/team/fanart/qvpvwq1421747716.jpg"]},"Bournemouth":{"stadium":"Vitality Stadium","photos":["https://r2.thesportsdb.com/images/media/team/fanart/q97rcl1731851813.jpg","https://r2.thesportsdb.com/images/media/team/fanart/sxrxwp1469485821.jpg","https://r2.thesportsdb.com/images/media/team/fanart/uqqwvw1469485695.jpg","https://r2.thesportsdb.com/images/media/team/fanart/uwryss1469485747.jpg"]},"Brentford":{"stadium":"Brentford Community Stadium","photos":["https://r2.thesportsdb.com/images/media/team/fanart/o3tsj61709393682.jpg","https://r2.thesportsdb.com/images/media/team/fanart/qjo5jq1709393566.jpg","https://r2.thesportsdb.com/images/media/team/fanart/gn7h2k1709393496.jpg","https://r2.thesportsdb.com/images/media/team/fanart/til7s51731828416.jpg"]},"Brighton":{"stadium":"American Express Stadium","photos":["https://r2.thesportsdb.com/images/media/team/fanart/9nla2h1731852454.jpg","https://r2.thesportsdb.com/images/media/team/fanart/2f41gp1504211039.jpg","https://r2.thesportsdb.com/images/media/team/fanart/bfasc71504211054.jpg","https://r2.thesportsdb.com/images/media/team/fanart/nfo32o1504211067.jpg"]},"Chelsea":{"stadium":"Stamford Bridge","photos":["https://r2.thesportsdb.com/images/media/team/fanart/v2gwen1731827710.jpg","https://r2.thesportsdb.com/images/media/team/fanart/4cuiqc1731852088.jpg","https://r2.thesportsdb.com/images/media/team/fanart/0cdigo1709392316.jpg","https://r2.thesportsdb.com/images/media/team/fanart/5wlvav1709392191.jpg"]},"Coventry City":{"stadium":"The Coventry Building Society Arena","photos":["https://r2.thesportsdb.com/images/media/team/fanart/ay2hf91534861338.jpg","https://r2.thesportsdb.com/images/media/team/fanart/w3ylmq1534861316.jpg","https://r2.thesportsdb.com/images/media/team/fanart/9tcz911534861367.jpg","https://r2.thesportsdb.com/images/media/team/fanart/eqts3i1534861408.jpg"]},"Crystal Palace":{"stadium":"Selhurst Park","photos":["https://r2.thesportsdb.com/images/media/team/fanart/svsvqv1424367005.jpg","https://r2.thesportsdb.com/images/media/team/fanart/3trd0z1547482101.jpg","https://r2.thesportsdb.com/images/media/team/fanart/yvuwup1424367035.jpg","https://r2.thesportsdb.com/images/media/team/fanart/ryuspy1424367053.jpg"]},"Everton":{"stadium":"Hill Dickinson Stadium","photos":["https://r2.thesportsdb.com/images/media/team/fanart/yyuypw1420393451.jpg","https://r2.thesportsdb.com/images/media/team/fanart/yvxsuy1421360829.jpg","https://r2.thesportsdb.com/images/media/team/fanart/tuvwus1421361016.jpg","https://r2.thesportsdb.com/images/media/team/fanart/sppyvw1421360906.jpg"]},"Fulham":{"stadium":"Craven Cottage","photos":["https://r2.thesportsdb.com/images/media/team/fanart/jv19st1532296431.jpg","https://r2.thesportsdb.com/images/media/team/fanart/vtj30z1532296500.jpg","https://r2.thesportsdb.com/images/media/team/fanart/o4lhkf1532296527.jpg","https://r2.thesportsdb.com/images/media/team/fanart/flhg8e1532296446.jpg"]},"Hull City":{"stadium":"The MKM Stadium","photos":["https://r2.thesportsdb.com/images/media/team/fanart/wsqyss1424365992.jpg","https://r2.thesportsdb.com/images/media/team/fanart/yyuttp1424366011.jpg","https://r2.thesportsdb.com/images/media/team/fanart/uvxusy1424366026.jpg","https://r2.thesportsdb.com/images/media/team/fanart/wwxvxp1424366045.jpg"]},"Ipswich Town":{"stadium":"Portman Road","photos":["https://r2.thesportsdb.com/images/media/team/fanart/tv2x1i1731539807.jpg","https://r2.thesportsdb.com/images/media/team/fanart/pziqlx1731539827.jpg","https://r2.thesportsdb.com/images/media/team/fanart/8uyh8k1731539847.jpg","https://r2.thesportsdb.com/images/media/team/fanart/x8c9jo1537208459.jpg"]},"Leeds United":{"stadium":"Elland Road","photos":["https://r2.thesportsdb.com/images/media/team/fanart/qgu92c1731540136.jpg","https://r2.thesportsdb.com/images/media/team/fanart/41a8l71793806211.jpg","https://r2.thesportsdb.com/images/media/team/fanart/nnov8n1793806241.jpg","https://r2.thesportsdb.com/images/media/team/fanart/vyuvwx1420731182.jpg"]},"Liverpool":{"stadium":"Anfield","photos":["https://r2.thesportsdb.com/images/media/team/fanart/uj7bqd1731851977.jpg","https://r2.thesportsdb.com/images/media/team/fanart/6nqa501550062129.jpg","https://r2.thesportsdb.com/images/media/team/fanart/wwyxss1454449556.jpg","https://r2.thesportsdb.com/images/media/team/fanart/xuxttq1424215976.jpg"]},"Manchester City":{"stadium":"Etihad Stadium","photos":["https://r2.thesportsdb.com/images/media/team/fanart/t7rbvo1731826240.jpg","https://r2.thesportsdb.com/images/media/team/fanart/vpswup1420244120.jpg","https://r2.thesportsdb.com/images/media/team/fanart/qxvuqw1424220465.jpg","https://r2.thesportsdb.com/images/media/team/fanart/rupryr1424220639.jpg"]},"Manchester United":{"stadium":"Old Trafford","photos":["https://r2.thesportsdb.com/images/media/team/fanart/dcghc71731852252.jpg","https://r2.thesportsdb.com/images/media/team/fanart/1x84vm1641155665.jpg","https://r2.thesportsdb.com/images/media/team/fanart/9pl9fi1641155714.jpg","https://r2.thesportsdb.com/images/media/team/fanart/quuytw1424229564.jpg"]},"Newcastle United":{"stadium":"St James Park","photos":["https://r2.thesportsdb.com/images/media/team/fanart/wrryur1420579232.jpg","https://r2.thesportsdb.com/images/media/team/fanart/srxqux1420579374.jpg","https://r2.thesportsdb.com/images/media/team/fanart/utpttq1424547277.jpg","https://r2.thesportsdb.com/images/media/team/fanart/ytsupr1424547300.jpg"]},"Nottingham Forest":{"stadium":"City Ground","photos":["https://r2.thesportsdb.com/images/media/team/fanart/5nqhti1731315142.jpg","https://r2.thesportsdb.com/images/media/team/fanart/ws3ui61731315162.jpg","https://r2.thesportsdb.com/images/media/team/fanart/ocmpmi1731315209.jpg","https://r2.thesportsdb.com/images/media/team/fanart/9wdx3c1731315186.jpg"]},"Sunderland":{"stadium":"Stadium of Light","photos":["https://r2.thesportsdb.com/images/media/team/fanart/6ycf521753596865.jpg","https://r2.thesportsdb.com/images/media/team/fanart/spyxny1793889223.jpg","https://r2.thesportsdb.com/images/media/team/fanart/yqy2qi1793889252.jpg","https://r2.thesportsdb.com/images/media/team/fanart/p8i6sy1753596978.jpg"]},"Tottenham Hotspur":{"stadium":"Tottenham Hotspur Stadium","photos":["https://r2.thesportsdb.com/images/media/team/fanart/b100fs1731826535.jpg","https://r2.thesportsdb.com/images/media/team/fanart/s4rayz1731826561.jpg","https://r2.thesportsdb.com/images/media/team/fanart/tuuwpy1424110617.jpg","https://r2.thesportsdb.com/images/media/team/fanart/xywqqs1421078139.jpg"]}};
const LEAGUE_PHOTOS = ["https://r2.thesportsdb.com/images/media/league/fanart/odberp1725731801.jpg","https://r2.thesportsdb.com/images/media/league/fanart/s0ozu31725731959.jpg","https://r2.thesportsdb.com/images/media/league/fanart/44vpk61725732073.jpg","https://r2.thesportsdb.com/images/media/league/fanart/grmbt01725731922.jpg"];

// Words/nicknames used in headlines, mapped to the canonical club names above.
const CLUB_MENTIONS = [
  ["Arsenal","Arsenal"],["Gunners","Arsenal"],["Aston Villa","Aston Villa"],["Villa","Aston Villa"],
  ["Bournemouth","Bournemouth"],["Cherries","Bournemouth"],["Brentford","Brentford"],
  ["Brighton","Brighton"],["Seagulls","Brighton"],["Chelsea","Chelsea"],["Coventry","Coventry City"],
  ["Crystal Palace","Crystal Palace"],["Palace","Crystal Palace"],["Everton","Everton"],["Toffees","Everton"],
  ["Fulham","Fulham"],["Hull","Hull City"],["Ipswich","Ipswich Town"],["Leeds","Leeds United"],
  ["Liverpool","Liverpool"],["Manchester City","Manchester City"],["Man City","Manchester City"],
  ["Manchester United","Manchester United"],["Man Utd","Manchester United"],["Man United","Manchester United"],
  ["Newcastle","Newcastle United"],["Magpies","Newcastle United"],["Nottingham Forest","Nottingham Forest"],
  ["Forest","Nottingham Forest"],["Sunderland","Sunderland"],["Tottenham","Tottenham Hotspur"],["Spurs","Tottenham Hotspur"]
];
// Surnames that are also everyday words are ignored so they are not mistaken for players.
const NAME_STOPWORDS = new Set("king white young james mount rice wood gray grey long little hill lewis rose stones gross page bell walker ward will hope best young moore armstrong cash dunk kelly mings".split(" "));

function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g,"\\$&"); }

function findClubs(text) {
  const found=[];
  for(const [term,club] of CLUB_MENTIONS){
    const match=new RegExp(`\\b${escapeRegex(term)}\\b`).exec(text);
    if(match)found.push({club,index:match.index});
  }
  found.sort((a,b)=>a.index-b.index);
  return [...new Set(found.map(item=>item.club))];
}

function buildPlayerIndex(fpl) {
  const index=[];
  if(!Array.isArray(fpl?.elements)||!Array.isArray(fpl?.teams))return index;
  const teamById=new Map(fpl.teams.map(team=>[team.id,canonicalClub(team.name||"")]));
  for(const player of fpl.elements){
    const club=teamById.get(player.team);
    if(!club||Number(player.minutes||0)<180)continue;
    const full=[player.first_name,player.second_name].filter(Boolean).join(" ");
    const names=new Set();
    const web=String(player.web_name||"");
    if(web.length>=4&&!/[.]/.test(web))names.add(web);
    const surname=String(player.second_name||"").split(/\s+/).pop()||"";
    if(surname.length>=4)names.add(surname);
    for(const name of names){
      if(NAME_STOPWORDS.has(name.toLowerCase()))continue;
      index.push({name,full:web&&!/[.]/.test(web)&&web.split(/\s+/).length>1?web:full,club});
    }
  }
  return index;
}

function findPlayer(text,playerIndex) {
  let best=null;
  for(const player of playerIndex){
    const match=new RegExp(`(^|[^\\p{L}])${escapeRegex(player.name)}(?![\\p{L}])`,"u").exec(text);
    if(match&&(!best||match.index<best.index))best={...player,index:match.index};
  }
  return best;
}

// Decide what a story is about: the clubs and (where named) the player in the headline,
// falling back to the summary. Used to choose topic-related replacement images.
function storyTopic(story,playerIndex) {
  const title=String(story.title||"");
  const summary=String(story.summary||story.previewSummary||"").slice(0,600);
  // Clubs named in the story take priority; a named player's club is only added after them.
  let clubs=findClubs(title);
  if(!clubs.length)clubs=findClubs(summary);
  const player=findPlayer(title,playerIndex)||(clubs.length?null:findPlayer(summary,playerIndex));
  if(player&&!clubs.includes(player.club))clubs=[...clubs,player.club];
  return {clubs:clubs.slice(0,2),player:player?player.full:""};
}

function clubPhotoCandidates(clubs,rank) {
  const out=[];
  clubs.forEach((club,position)=>{
    const entry=CLUB_PHOTOS[club];
    if(!entry)return;
    const count=position===0?2:1;
    for(let i=0;i<count;i++){
      const photo=entry.photos[(rank+i)%entry.photos.length];
      out.push({image:photo,imageKind:"Related image",imageCredit:`${club} · TheSportsDB`,imageLicense:"",imageSourceUrl:"https://www.thesportsdb.com/"});
    }
  });
  const league=LEAGUE_PHOTOS[rank%LEAGUE_PHOTOS.length];
  out.push({image:league,imageKind:"Related image",imageCredit:"Premier League · TheSportsDB",imageLicense:"",imageSourceUrl:"https://www.thesportsdb.com/"});
  return out;
}

function upscaleBbcImage(url) {
  // BBC feeds supply 240px thumbnails; the same image is published at larger widths.
  // (Only "standard" images are resized; BBC's branded variants exist at one fixed width.)
  return String(url||"").replace(/(ichef\.bbci\.co\.uk\/(?:ace\/)?standard\/)\d{2,4}\//,"$1976/");
}

const IMAGE_HOSTS = new Set([
  "i.guim.co.uk","media.guim.co.uk","ichef.bbci.co.uk","e0.365dm.com",
  "resources.premierleague.com","resources.premierleague.pulselive.com",
  "commons.wikimedia.org","upload.wikimedia.org","a.espncdn.com",
  "image-cdn.espn.com","media.api-sports.io","i2-prod.mirror.co.uk",
  "static.independent.co.uk","images.daznservices.com","api.openverse.org","images.openverse.org",
  "cdn.openverse.org","live.staticflickr.com","farm1.staticflickr.com","farm2.staticflickr.com",
  "farm3.staticflickr.com","farm4.staticflickr.com","farm5.staticflickr.com","farm6.staticflickr.com",
  "farm7.staticflickr.com","farm8.staticflickr.com","images.unsplash.com","images.pexels.com",
  "media.gettyimages.com","i.guim.co.uk","ichef.bbci.co.uk","images.performgroup.com",
  "r2.thesportsdb.com","www.thesportsdb.com","espncdn.com"
]);
const CORS = {
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Methods":"GET, OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type, Accept, Cache-Control, Pragma",
  "Access-Control-Max-Age":"86400",
  "Vary":"Origin"
};
const JSON_CACHE = "no-store, no-cache, must-revalidate";

function json(body,status=200,extra={}) {
  return new Response(JSON.stringify(body),{status,headers:{...CORS,"Content-Type":"application/json; charset=utf-8","Cache-Control":JSON_CACHE,...extra}});
}
function errMessage(error) {
  return error instanceof Error ? error.message : String(error || "Unknown error");
}
function decodeEntities(value="") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1")
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)))
    .replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"')
    .replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">")
    .replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
}
function attr(tag,name) {
  const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const match=String(tag||"").match(new RegExp(`\\b${escaped}\\s*=\\s*[\"']([^\"']*)[\"']`,"i"));
  // Attribute values are HTML-encoded (e.g. Guardian image URLs contain "&amp;").
  // Decode them so signed image URLs keep their query parameters intact.
  return (match?.[1] || "").replace(/&amp;/gi,"&").replace(/&#38;/g,"&").replace(/&quot;/gi,'"').replace(/&#39;/g,"'");
}
function absoluteHttpUrl(value,base) {
  try {
    const u=new URL(value,base);
    return u.protocol==="https:" ? u.href : "";
  } catch { return ""; }
}
function canonicalClub(name) {
  const cleaned=String(name||"").replace(/\s+/g," ").trim();
  if(!cleaned)return null;
  return CLUB_LOOKUP.get(cleaned.toLowerCase())||cleaned;
}
function clubRecord(name,overrides={}) {
  const known=KNOWN_CLUBS.find(club=>club.name===name);
  const initials=String(name||"").replace(/[^A-Za-z]/g,"").slice(0,3).toUpperCase()||"FC";
  const record={name,display:known?.display||name,short:known?.short||initials,badge:known?.badge||0};
  for(const [key,value] of Object.entries(overrides))if(value)record[key]=value;
  return record;
}
// --- Season ---------------------------------------------------------------------------
// FPL switches to the new season each July; its first gameweek deadline gives the season.
// Without FPL, a new season is assumed from 1 July.
function seasonFromStartYear(year) {
  return {startYear:year,season:`${year}-${String(year+1).slice(-2)}`,code:`${String(year).slice(-2)}${String(year+1).slice(-2)}`};
}
function seasonContext(bootstrap) {
  const firstDeadline=Array.isArray(bootstrap?.events)?bootstrap.events[0]?.deadline_time:null;
  const year=firstDeadline?new Date(firstDeadline).getUTCFullYear():NaN;
  if(Number.isInteger(year))return seasonFromStartYear(year);
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/London",year:"numeric",month:"2-digit"}).format(new Date());
  const [y,m]=today.split("-").map(Number);
  return seasonFromStartYear(m>=7?y:y-1);
}
// Roughly how many results there should be so far, so a cut-off file is not mistaken for a
// complete one. Early in the season this is small, so the table updates from the first round.
function minimumResults(bootstrap,ctx) {
  if(!Array.isArray(bootstrap?.events)||seasonContext(bootstrap).season!==ctx.season)return 1;
  return Math.floor(bootstrap.events.filter(event=>event.finished).length*10*0.8);
}
// The season's 20 clubs: from FPL, else the built-in 2026/27 list, else from the results.
function seasonClubs(ctx,bootstrap) {
  if(Array.isArray(bootstrap?.teams)&&bootstrap.teams.length===20&&seasonContext(bootstrap).season===ctx.season){
    return {source:"Fantasy Premier League",clubs:bootstrap.teams.map(team=>{
      const name=canonicalClub(team.name||team.short_name||"");
      return clubRecord(name,{short:team.short_name,badge:Number(team.code)||0});
    })};
  }
  if(ctx.season===BUILT_IN_SEASON)return {source:"built-in list",clubs:BUILT_IN_CLUBS.map(name=>clubRecord(name))};
  return {source:"results",clubs:null};
}
function clubsFromResults(results) {
  const names=[...new Set(results.flatMap(result=>[result.home,result.away]))];
  if(names.length!==20)throw new Error(`Could not work out the season's clubs (${names.length} found in the results).`);
  return names.map(name=>clubRecord(name));
}
function matchKey(match) { return `${match.date}|${match.home}|${match.away}`; }

async function fetchResponse(url,accept="*/*",timeoutMs=12000,cacheTtl=300) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try {
    const response=await fetch(url,{
      headers:{"Accept":accept,"User-Agent":"Mozilla/5.0 (compatible; PremierLeaguePersonalTable/3.0)"},
      signal:controller.signal,
      cf:{cacheEverything:true,cacheTtl}
    });
    if(!response.ok)throw new Error(`${new URL(url).hostname} returned HTTP ${response.status}`);
    return response;
  } finally { clearTimeout(timer); }
}
async function fetchText(url,accept="text/html,application/xml,text/xml,*/*",timeoutMs=12000,cacheTtl=300) {
  const response=await fetchResponse(url,accept,timeoutMs,cacheTtl);
  return {text:await response.text(),lastModified:response.headers.get("last-modified")||null,etag:response.headers.get("etag")||null};
}
async function fetchJson(url,timeoutMs=12000,cacheTtl=300) {
  const response=await fetchResponse(url,"application/json",timeoutMs,cacheTtl);
  return await response.json();
}
function parseItems(xml,feed) {
  return [...String(xml).matchAll(/<item\b[\s\S]*?<\/item>/gi)].map(match=>{
    const block=match[0];
    const get=tag=>decodeEntities(block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`,`i`))?.[1]||"");
    const linkNode=block.match(/<link\b[^>]*>/i)?.[0]||"";
    let url=get("link")||attr(linkNode,"href");
    url=absoluteHttpUrl(url,feed.url);
    const imageNodes=[...block.matchAll(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*>/gi)].map(m=>m[0]);
    imageNodes.sort((a,b)=>Number(attr(b,"width")||0)-Number(attr(a,"width")||0));
    const image=upscaleBbcImage(absoluteHttpUrl(attr(imageNodes[0],"url"),url));
    const creditNode=block.match(/<media:credit\b[^>]*>([\s\S]*?)<\/media:credit>/i)?.[1]||"";
    return {
      title:get("title"),url,publisher:feed.publisher,sourceWeight:feed.weight,
      summary:cleanSnippet(get("content:encoded")||get("description")),
      published:get("pubDate")||get("dc:date")||"",image,imageKind:image?"Article image":"",
      imageCredit:decodeEntities(creditNode)
    };
  }).filter(item=>item.title&&item.url);
}
function cleanSnippet(value) {
  return decodeEntities(value).replace(/\s+/g," ").trim().slice(0,420);
}
function isPremierLeague(story) {
  const text=`${story.title||""} ${story.summary||""}`.toLowerCase();
  return story.leagueVerified===true || CLUB_TERMS.some(term=>text.includes(term)) || /epl|english top flight|top flight/.test(text);
}
function hoursOld(published) {
  const t=new Date(published).getTime();
  return Number.isFinite(t)?Math.max(0,(Date.now()-t)/3600000):72;
}
function scoreStory(story) {
  const age=hoursOld(story.publishedAt||story.published);
  const freshness=Math.max(0,35-age*0.45);
  const text=`${story.title||""} ${story.summary||""}`.toLowerCase();
  const relevance=Math.min(12,CLUB_TERMS.reduce((count,term)=>count+(text.includes(term)?1:0),0)*2);
  const recency=age<6?12:age<24?7:age<48?3:0;
  return Number((Number(story.sourceWeight||5)+freshness+relevance+recency).toFixed(2));
}
function cleanArticleParagraph(value) {
  return decodeEntities(String(value||"")
    .replace(/<br\s*\/?\s*>/gi," ")
    .replace(/<\/p\s*>/gi," ")
    .replace(/<[^>]+>/g," "))
    .replace(/[\t\r ]+/g," ").replace(/\s+/g," ").trim();
}

function parseStructuredArticleBody(html) {
  const bodies=[];
  const scripts=[...String(html).matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  function walk(value) {
    if(!value)return;
    if(Array.isArray(value)){for(const item of value)walk(item);return;}
    if(typeof value!=="object")return;
    if(typeof value.articleBody==="string"&&value.articleBody.trim())bodies.push(value.articleBody);
    for(const child of Object.values(value))if(child&&typeof child==="object")walk(child);
  }
  for(const script of scripts){try{walk(JSON.parse(script[1]));}catch{/* Publishers sometimes emit invalid JSON-LD. */}}
  return bodies.sort((a,b)=>b.length-a.length)[0]||"";
}

function articleParagraphsFromHtml(html) {
  const articleBlocks=[...String(html).matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/gi)].map(match=>match[0]);
  const mainBlocks=[...String(html).matchAll(/<main\b[^>]*>[\s\S]*?<\/main>/gi)].map(match=>match[0]);
  const candidates=[...articleBlocks,...mainBlocks];
  candidates.sort((a,b)=>[...b.matchAll(/<p\b/gi)].length-[...a.matchAll(/<p\b/gi)].length);
  const scope=candidates[0]||String(html);
  const paragraphs=[...scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(match=>cleanArticleParagraph(match[1]))
    .filter(text=>text.length>=55&&!/^(advertisement|related|read more|sign up|subscribe|listen to|follow us|share this article|more on this story)\b/i.test(text));
  return paragraphs;
}

function readerTextParagraphs(text) {
  return String(text||"").replace(/\r/g,"")
    .split(/\n\s*\n+/)
    .map(part=>cleanArticleParagraph(part.replace(/^#{1,6}\s*/gm,"").replace(/\[([^\]]+)\]\([^)]*\)/g,"$1")))
    .filter(part=>part.length>=55&&!/^(title:|url source:|markdown content:|published time:|author:|website:|[|\-]{3,})/i.test(part));
}

function articleSentences(paragraphs) {
  let sequence=0;
  return paragraphs.flatMap((paragraph,index)=>{
    const clean=cleanArticleParagraph(paragraph);
    return (clean.match(/[^.!?]+[.!?]+(?:[”’\"'](?=\s|$))?|[^.!?]+$/g)||[])
      .map(sentence=>sentence.trim()).filter(sentence=>sentence.length>=45)
      .map(sentence=>({text:sentence,paragraph:index,index:sequence++}));
  });
}

function summariseFullStory(paragraphs,title,preview="") {
  const cleanParagraphs=(paragraphs||[]).map(cleanArticleParagraph).filter(p=>p.length>=45);
  let sentences=articleSentences(cleanParagraphs);
  if(sentences.length<4&&preview){
    const extra=articleSentences([preview]);
    sentences=[...sentences,...extra];
  }
  if(!sentences.length){
    const p=cleanArticleParagraph(preview)||"The publisher's accessible preview does not provide enough article text to summarise the full report.";
    const second="The full report is available from the original publisher; this summary uses only the material made available in its public feed or page preview.";
    return {summary:`${p}\n\n${second}`,coverage:"Publisher preview only"};
  }
  const stop=new Set("about after again against all also although among and are article away been before being below between both could did does during each first for from further had has have here how into its just last more most news not now onto only other our out over said says she should some such than that the their them then there these they this those through time under until very was were what when where which while who will with would your club team season match league premier united city town football manager player players".split(" "));
  const titleTerms=new Set((String(title||"").toLowerCase().match(/[a-z0-9]{3,}/g)||[]).filter(w=>!stop.has(w)));
  const freq=new Map();
  for(const sentence of sentences){
    const words=(sentence.text.toLowerCase().match(/[a-z0-9]{3,}/g)||[]).filter(w=>!stop.has(w));
    for(const word of new Set(words))freq.set(word,(freq.get(word)||0)+1);
  }
  const total=sentences.length;
  const ranked=sentences.map((sentence,index)=>{
    const words=(sentence.text.toLowerCase().match(/[a-z0-9]{3,}/g)||[]).filter(w=>!stop.has(w));
    const unique=[...new Set(words)];
    const topical=unique.reduce((sum,w)=>sum+(titleTerms.has(w)?2.8:0),0);
    const informative=unique.reduce((sum,w)=>sum+Math.log(1+(total/(freq.get(w)||1))),0)/Math.max(1,Math.sqrt(unique.length));
    const position=index/(Math.max(1,total-1));
    const edge=(position<0.18?1.8:position>0.78?1.2:0.4);
    const numberBoost=/\b\d+\b|%|£|€/.test(sentence.text)?0.7:0;
    const lengthPenalty=sentence.text.split(/\s+/).length>42?1.2:0;
    const boilerplate=/read more|click here|subscribe|newsletter|follow us|advertisement/i.test(sentence.text)?8:0;
    return {...sentence,index,score:topical+informative+edge+numberBoost-lengthPenalty-boilerplate};
  });
  const maxWords=170;const targetCount=Math.min(8,Math.max(6,Math.ceil(total*0.25)));
  const chosen=[];let wordsUsed=0;
  // Deliberately take key points from the opening, middle and closing sections.
  // This stops the summary collapsing into only the first couple of paragraphs.
  const third=Math.ceil(total/3);
  const sections=[ranked.filter(item=>item.index<third),ranked.filter(item=>item.index>=third&&item.index<2*third),ranked.filter(item=>item.index>=2*third)];
  for(const section of sections){
    for(const candidate of section.sort((a,b)=>b.score-a.score).slice(0,2)){
      const count=candidate.text.split(/\s+/).length;
      if(wordsUsed+count<=maxWords&&!chosen.some(item=>item.index===candidate.index)){chosen.push(candidate);wordsUsed+=count;}
    }
  }
  for(const candidate of ranked.sort((a,b)=>b.score-a.score)){
    const count=candidate.text.split(/\s+/).length;
    if(chosen.length>=targetCount)break;
    if(wordsUsed+count<=maxWords&&!chosen.some(item=>item.index===candidate.index)){chosen.push(candidate);wordsUsed+=count;}
  }
  if(chosen.length<3){
    for(const sentence of ranked.sort((a,b)=>a.index-b.index)){if(!chosen.some(item=>item.index===sentence.index)){chosen.push(sentence);if(chosen.length>=4)break;}}
  }
  chosen.sort((a,b)=>a.index-b.index);
  const selected=chosen.map(item=>item.text);
  // Split the selected points across two readable paragraphs so the hover brief
  // covers the report's lead, substantive developments and later context.
  let split=Math.ceil(selected.length/2);
  if(split<2)split=2;
  const first=selected.slice(0,split).join(" ");
  const second=selected.slice(split).join(" ")||"The available article text contains limited additional detail beyond the opening report. Open the publisher's article for the complete account and any later updates.";
  return {summary:`${first}\n\n${second}`,coverage:cleanParagraphs.length>=3?"Full article text":"Article text / public preview"};
}

async function getArticleMeta(story,budget={reader:4}) {
  let html="";let bodyParagraphs=[];let structuredBody="";
  try {
    const result=await fetchText(story.url,"text/html,application/xhtml+xml,*/*",9000,900);
    html=result.text;
    const metas=[...html.matchAll(/<meta\b[^>]*>/gi)].map(match=>match[0]);
    const meta=(wanted)=>{
      const tag=metas.find(node=>(attr(node,"property")||attr(node,"name")||attr(node,"itemprop")).toLowerCase()===wanted.toLowerCase());
      return attr(tag,"content");
    };
    const ogImage=upscaleBbcImage(absoluteHttpUrl(meta("og:image")||meta("twitter:image"),story.url));
    const description=cleanSnippet(meta("og:description")||meta("description"));
    const title=decodeEntities(meta("og:title")||story.title);
    if(ogImage&&!story.image){story.image=ogImage;story.imageKind="Article image";story.imageCredit=story.imageCredit||story.publisher||"Publisher article";}
    else if(ogImage&&ogImage!==story.image)story.articleImageAlt=ogImage; // second copy of the article's own image
    if(description)story.previewSummary=description;
    if(title)story.title=title;
    bodyParagraphs=articleParagraphsFromHtml(html);
    structuredBody=parseStructuredArticleBody(html);
    if(structuredBody&&structuredBody.length>500&&bodyParagraphs.length<3)bodyParagraphs=readerTextParagraphs(structuredBody);
  } catch {/* RSS/ESPN source summaries remain as a fallback. */}

  let bodyText=bodyParagraphs.join("\n\n");
  // Reader extraction is capped per request to stay inside the free-plan subrequest limit.
  if(bodyText.length<900&&budget.reader>0){
    budget.reader--;
    try {
      // Jina Reader is a second extraction path for sites that render article copy
      // client-side or block a basic Worker HTML request. It is used only when needed.
      const readerUrl=`https://r.jina.ai/${story.url}`;
      const reader=await fetchText(readerUrl,"text/plain",14000,1800);
      const readerBody=readerTextParagraphs(reader.text);
      if(readerBody.join(" ").length>bodyText.length)bodyText=readerBody.join("\n\n");
    } catch {/* Article preview remains available if reader extraction is unavailable. */}
  }
  const paragraphs=bodyText?bodyText.split(/\n\s*\n/):[];
  const summary=summariseFullStory(paragraphs,story.title,story.summary||story.previewSummary||"");
  story.summary=summary.summary;
  story.summaryCoverage=summary.coverage;
  return story;
}

async function openverseRelatedImages(query,limit=3,origin="") {
  try {
    const url=new URL(OPENVERSE_IMAGES_URL);
    // Search for the story's subject (a named player or the club's stadium), not the
    // whole headline: full headlines almost never match an openly licensed photo.
    url.searchParams.set("q",query);
    url.searchParams.set("page_size","20");
    url.searchParams.set("license","cc0,by,by-sa");
    url.searchParams.set("mature","false");
    const payload=await fetchJson(url.href,10000,3600);
    const results=Array.isArray(payload.results)?payload.results:[];
    const images=[];
    for(const item of results){
      const id=String(item.id||"");
      const license=String(item.license||"").toLowerCase();
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))continue;
      if(!["cc0","by","by-sa"].includes(license))continue;
      // Only wide, reasonably large photos fit the 16:9 news cards without looking blurred.
      if(Number(item.width||0)<800||Number(item.width||0)<=Number(item.height||0))continue;
      images.push({
        image:`${origin}/api/openverse-image?id=${encodeURIComponent(id)}`,
        imageKind:"Related image",
        imageCredit:decodeEntities(item.creator||item.attribution||item.provider||"Openverse contributor"),
        imageLicense:({"cc0":"CC0","by":"CC BY","by-sa":"CC BY-SA"})[license]||license.toUpperCase(),
        imageSourceUrl:absoluteHttpUrl(item.foreign_landing_url||item.detail_url||"", "https://openverse.org/")||"https://openverse.org/"
      });
      if(images.length>=limit)break;
    }
    return images;
  } catch {return [];}
}

async function wikimediaRelatedImages(query,limit=2) {
  try {
    const encoded=encodeURIComponent(`${query} football Premier League`);
    const url=`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encoded}&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=1200&format=json&origin=*`;
    const response=await fetchJson(url,9000,3600);
    const pages=Object.values(response.query?.pages||{});
    const images=[];
    for(const page of pages){
      const info=page.imageinfo?.[0];
      if(!info?.thumburl&&!info?.url)continue;
      const ext=info.extmetadata||{};
      const licence=decodeEntities(ext.LicenseShortName?.value||"");
      if(!/CC0|Public domain|CC BY|CC BY-SA/i.test(licence))continue;
      images.push({
        image:absoluteHttpUrl(info.thumburl||info.url,"https://commons.wikimedia.org/"),
        imageKind:"Related image",
        imageCredit:decodeEntities(ext.Artist?.value||ext.Credit?.value||"Wikimedia Commons"),
        imageLicense:licence,
        imageSourceUrl:absoluteHttpUrl(info.descriptionurl,"https://commons.wikimedia.org/")
      });
      if(images.length>=limit)break;
    }
    return images;
  } catch {return [];}
}

function espnArticleStory(article) {
  const webUrl=article.links?.web?.href||article.links?.mobile?.href||"";
  const url=absoluteHttpUrl(webUrl,"https://www.espn.com/");
  if(!url||!article.headline)return null;
  const image=(article.images||[]).find(item=>item.type==="header")||(article.images||[]).find(item=>item.url);
  const img=image?absoluteHttpUrl(image.url,url):"";
  return {
    title:decodeEntities(article.headline),url,publisher:"ESPN",sourceWeight:8,
    summary:cleanSnippet(article.description||article.caption||""),
    published:article.published||article.lastModified||"",publishedAt:article.published||article.lastModified||"",
    image:img,imageKind:img?"Article image":"",imageCredit:decodeEntities(image?.credit||"ESPN"),
    leagueVerified:(article.categories||[]).some(category=>String(category.description||"").toLowerCase()==="english premier league"||String(category.league?.id||"")==="700")
  };
}
function imageHostAllowed(hostname) {
  const host=String(hostname||"").toLowerCase();
  return IMAGE_HOSTS.has(host) || [...IMAGE_HOSTS].some(allowed=>host.endsWith(`.${allowed}`));
}
function imageReferer(hostname) {
  const host=String(hostname||"").toLowerCase();
  if(host.endsWith("guim.co.uk"))return "https://www.theguardian.com/";
  if(host.endsWith("bbc.co.uk")||host.endsWith("bbci.co.uk"))return "https://www.bbc.co.uk/";
  if(host.endsWith("365dm.com"))return "https://www.skysports.com/";
  if(host.includes("premierleague"))return "https://www.premierleague.com/";
  if(host.endsWith("wikimedia.org"))return "https://commons.wikimedia.org/";
  if(host.endsWith("thesportsdb.com"))return "https://www.thesportsdb.com/";
  return "https://www.espn.com/";
}
async function proxyOpenverseImage(url) {
  const id=url.searchParams.get("id")||"";
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return new Response("Invalid Openverse image id.",{status:400});
  try {
    const upstream=await fetch(`https://api.openverse.org/v1/images/${id}/thumb/?full_size=false&compressed=true`,{
      headers:{"Accept":"image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8","User-Agent":"PremierLeaguePersonalTable/3.2 (image thumbnail)"},
      cf:{cacheEverything:true,cacheTtl:86400}
    });
    let image=upstream;
    let contentType=(upstream.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
    if(!upstream.ok||!contentType.startsWith("image/")){
      // Openverse sometimes has no thumbnail for an image ("Thumbnail unavailable from
      // provider"). Fall back to the original openly licensed file from its host.
      const detail=await fetchJson(`https://api.openverse.org/v1/images/${id}/`,10000,86400);
      const original=absoluteHttpUrl(detail?.url||"","https://openverse.org/");
      if(!original||!imageHostAllowed(new URL(original).hostname))return new Response("Openverse image is unavailable.",{status:502});
      image=await fetch(original,{headers:{"Accept":"image/*","User-Agent":"PremierLeaguePersonalTable/3.3 (image)"},cf:{cacheEverything:true,cacheTtl:86400}});
      contentType=(image.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
      if(!image.ok||!contentType.startsWith("image/"))return new Response("Openverse image is unavailable.",{status:502});
    }
    return new Response(image.body,{status:200,headers:{...CORS,"Content-Type":contentType,"Cache-Control":"public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800","X-Content-Type-Options":"nosniff"}});
  } catch(error) {return new Response(`Openverse image fetch failed: ${errMessage(error)}`,{status:502});}
}

async function proxyImage(url) {
  const raw=url.searchParams.get("url")||"";
  if(!raw||raw.length>4000)return new Response("Missing or invalid image URL.",{status:400});
  let target;
  try { target=new URL(raw); } catch { return new Response("Invalid image URL.",{status:400}); }
  if(target.protocol!=="https:"||!imageHostAllowed(target.hostname))return new Response("Image host is not permitted.",{status:403});
  let upstream=null;
  for(let hop=0;hop<5;hop++){
    if(target.protocol!=="https:"||!imageHostAllowed(target.hostname))return new Response("Image redirect host is not permitted.",{status:403});
    upstream=await fetch(target.href,{
      headers:{
        "Accept":"image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        "Referer":imageReferer(target.hostname),
        "User-Agent":"Mozilla/5.0 (compatible; PremierLeaguePersonalTable/3.1)"
      },
      redirect:"manual",
      cf:{cacheEverything:true,cacheTtl:86400}
    });
    if([301,302,303,307,308].includes(upstream.status)){
      const location=upstream.headers.get("Location");
      if(!location)return new Response("Image redirect was incomplete.",{status:502});
      try { target=new URL(location,target); } catch { return new Response("Image redirect was invalid.",{status:502}); }
      continue;
    }
    break;
  }
  if(!upstream||[301,302,303,307,308].includes(upstream.status))return new Response("Too many image redirects.",{status:502});
  if(!upstream.ok)return new Response(`Image source returned HTTP ${upstream.status}.`,{status:502});
  const contentType=(upstream.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
  if(!contentType.startsWith("image/"))return new Response("The source did not return an image.",{status:502});
  return new Response(upstream.body,{
    status:200,
    headers:{
      ...CORS,
      "Content-Type":contentType,
      "Cache-Control":"public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options":"nosniff"
    }
  });
}

async function getNews(origin) {
  const collected=[];
  const sourceStatus=[];
  const espnPromise=(async()=>{
    const payload=await fetchJson(ESPN_NEWS_URL,12000,180);
    const articles=Array.isArray(payload.articles)?payload.articles:[];
    const mapped=articles.map(espnArticleStory).filter(Boolean);
    collected.push(...mapped);
    sourceStatus.push({source:"ESPN",ok:true,items:mapped.length});
  })().catch(error=>sourceStatus.push({source:"ESPN",ok:false,error:errMessage(error)}));
  const feedPromises=NEWS_FEEDS.map(async feed=>{
    try {
      const {text}=await fetchText(feed.url,"application/rss+xml,application/xml,text/xml,*/*",10000,180);
      const items=parseItems(text,feed);
      collected.push(...items);
      sourceStatus.push({source:feed.publisher,ok:true,items:items.length});
    } catch(error) {sourceStatus.push({source:feed.publisher,ok:false,error:errMessage(error)});}
  });
  await Promise.all([espnPromise,...feedPromises]);

  const unique=new Map();
  for(const item of collected){
    if(!/^https:\/\//i.test(item.url)||!isPremierLeague(item))continue;
    const normalized=new URL(item.url);normalized.searchParams.delete("at_medium");normalized.searchParams.delete("at_campaign");normalized.searchParams.delete("utm_source");normalized.searchParams.delete("utm_medium");
    const key=normalized.href.replace(/\/$/,"");
    const previous=unique.get(key);
    if(!previous||Number(item.sourceWeight||0)>Number(previous.sourceWeight||0))unique.set(key,{...item,url:item.url,publishedAt:item.publishedAt||item.published||new Date().toISOString()});
  }
  // Keep the list varied: at most two stories about the same match, three that name the same
  // club and two highlights videos. Stories left out are still offered to the club filter.
  const ranked=[...unique.values()].map(item=>({...item,score:scoreStory(item)})).sort((a,b)=>b.score-a.score);
  const clubCounts=new Map(),matchCounts=new Map();let highlights=0;
  let stories=[];const rest=[];
  for(const story of ranked){
    const clubs=findClubs(String(story.title||""));
    const match=clubs.length>=2?clubs.slice(0,2).sort().join("|"):"";
    const isHighlights=/\bhighlights\b/i.test(String(story.title||""));
    const allowed=stories.length<12&&clubs.every(club=>(clubCounts.get(club)||0)<3)&&(!match||(matchCounts.get(match)||0)<2)&&!(isHighlights&&highlights>=2);
    if(allowed){
      stories.push(story);
      for(const club of clubs)clubCounts.set(club,(clubCounts.get(club)||0)+1);
      if(match)matchCounts.set(match,(matchCounts.get(match)||0)+1);
      if(isHighlights)highlights++;
    } else rest.push(story);
  }
  while(stories.length<12&&rest.length)stories.push(rest.shift());
  const readerBudget={reader:4};
  const [enriched,fpl]=await Promise.all([
    Promise.all(stories.map(story=>getArticleMeta(story,readerBudget))),
    fetchJson(FPL_URL,12000,900).catch(()=>null)
  ]);
  stories=enriched.sort((a,b)=>scoreStory(b)-scoreStory(a)).slice(0,10);
  if(stories.length<10)throw new Error(`Only ${stories.length} usable Premier League stories were found; at least ten are needed.`);

  // Every story gets an ordered chain of images, so one always displays:
  //   1. the article's own image(s)
  //   2. curated photos of the club(s) in the story (built in, always available)
  //   3. openly licensed photos of the story's subject (named player, else club stadium)
  //   4. a Premier League photo
  // The dashboard walks this chain automatically if an image fails to load.
  const playerIndex=buildPlayerIndex(fpl);
  const teamCodes=new Map((fpl?.teams||[]).map(team=>[canonicalClub(team.name||""),Number(team.code)||0]));
  const topics=stories.map(story=>storyTopic(story,playerIndex));
  const imageSets=await Promise.all(stories.map(async (story,index)=>{
    const topic=topics[index];
    const club=topic.clubs[0];
    const query=topic.player||(club&&CLUB_PHOTOS[club]?CLUB_PHOTOS[club].stadium:"Premier League football stadium");
    const openverse=await openverseRelatedImages(query,2,origin);
    const candidates=[];
    if(story.articleImageAlt)candidates.push({image:story.articleImageAlt,imageKind:"Article image",imageCredit:story.imageCredit||story.publisher||"Publisher article",imageLicense:"",imageSourceUrl:story.url});
    // Curated club photos come before Openverse: they are always club-specific and sharp.
    const clubPhotos=clubPhotoCandidates(topic.clubs,index);
    candidates.push(...clubPhotos.slice(0,2),...openverse,...clubPhotos.slice(2));
    const uniqueImages=[];const seen=new Set([story.image||""]);
    for(const candidate of candidates){
      const key=candidate.image;
      if(key&&!seen.has(key)){seen.add(key);uniqueImages.push(candidate);}
    }
    return uniqueImages;
  }));

  const formatPublished=value=>{const date=new Date(value);return Number.isFinite(date.getTime())?date.toLocaleString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Europe/London",timeZoneName:"short"}):"";};
  const storyClubs=(story,extra=[])=>[...new Set([...findClubs(String(story.title||"")),...extra])];
  // Further stories (not summarised) so the page can show more when filtering by club.
  const shown=new Set(stories.map(story=>story.url));
  const more=[...enriched.filter(story=>!shown.has(story.url)),...rest].slice(0,40).map(story=>{
    const clubs=storyClubs(story,findClubs(String(story.previewSummary||story.summary||"").slice(0,300)));
    return {title:story.title,url:story.url,publisher:story.publisher||new URL(story.url).hostname,published:formatPublished(story.publishedAt||story.published),
      image:story.image||"",imageCredit:story.imageCredit||story.publisher||"",clubs,
      summary:cleanSnippet(story.previewSummary||String(story.summary||"").split(/\n\s*\n/)[0]||"").slice(0,300),
      topicClub:clubs[0]||"",topicBadge:clubs[0]?(teamCodes.get(clubs[0])||clubRecord(clubs[0]).badge):0};
  });
  const retrievedAt=new Date().toISOString();
  return {
    updatedAt:retrievedAt,retrievedAt,
    more,
    rankingBasis:"Estimated prominence, Premier League relevance and freshness. Publisher-wide readership counts are not consistently public.",
    summaryMethod:"Summaries are selected from the full article text where the publisher exposes it; a public reader-text extraction is used when direct page extraction is blocked. When neither is available, the summary is explicitly limited to the accessible publisher preview.",
    sourceStatus,
    news:stories.map((story,index)=>{
      const candidates=imageSets[index]||[];
      let image=story.image||"";
      let imageKind=story.imageKind||(image?"Article image":"Image unavailable");
      let imageCredit=story.imageCredit||story.publisher||"";
      let imageLicense=story.imageLicense||"";
      let imageSourceUrl=story.imageSourceUrl||"";
      let fallbacks=candidates;
      if(!image&&candidates.length){
        const selected=candidates[0];image=selected.image;imageKind=selected.imageKind;
        imageCredit=selected.imageCredit;imageLicense=selected.imageLicense;imageSourceUrl=selected.imageSourceUrl;
        fallbacks=candidates.slice(1);
      }
      const publishedDate=new Date(story.publishedAt||story.published||retrievedAt);
      return {
        rank:index+1,title:story.title,url:story.url,publisher:story.publisher||new URL(story.url).hostname,
        published:Number.isFinite(publishedDate.getTime())?publishedDate.toLocaleString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Europe/London",timeZoneName:"short"}):"",
        image,imageKind,imageCredit,imageLicense,imageSourceUrl,
        imageFallbacks:fallbacks,
        topicClub:topics[index].clubs[0]||"",
        topicBadge:teamCodes.get(topics[index].clubs[0])||(topics[index].clubs[0]?clubRecord(topics[index].clubs[0]).badge:0),
        clubs:storyClubs(story,topics[index].clubs),
        summary:story.summary||"The public publisher preview did not provide enough text for a fuller summary. Open the original article for the complete report.",
        summaryCoverage:story.summaryCoverage||"Publisher preview only"
      };
    })
  };
}

function parseCsv(text) {
  const rows=[];let row=[],field="",quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'&&text[i+1]==='"'){field+='"';i++;}
      else if(c==='"')quoted=false;
      else field+=c;
    } else if(c==='"')quoted=true;
    else if(c===','){row.push(field);field="";}
    else if(c==='\n'){row.push(field.replace(/\r$/,""));if(row.some(value=>value!==""))rows.push(row);row=[];field="";}
    else field+=c;
  }
  if(field.length||row.length){row.push(field.replace(/\r$/,""));if(row.some(value=>value!==""))rows.push(row);}
  if(rows.length<2)throw new Error("Football results CSV was empty.");
  const headers=rows.shift().map(value=>value.trim().replace(/^\uFEFF/,""));
  return rows.map(values=>{const item={};headers.forEach((header,index)=>item[header]=(values[index]??"").trim());return item;});
}
function numberOrNull(value) {
  if(value==null||String(value).trim()==="")return null;
  const parsed=Number(value);
  return Number.isFinite(parsed)?parsed:null;
}
function formatUkKickoff(instantValue) {
  const instant=new Date(instantValue);
  if(!Number.isFinite(instant.getTime()))throw new Error(`Invalid kickoff timestamp: ${instantValue}`);
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZoneName:"short"}).formatToParts(instant);
  const value=type=>parts.find(part=>part.type===type)?.value||"";
  // Some runtimes (including Cloudflare Workers) print "GMT+0"/"GMT+1" rather than GMT/BST.
  const rawTz=value("timeZoneName")||"UK time";
  const tz=({"GMT+0":"GMT","GMT+00:00":"GMT","UTC":"GMT","GMT+1":"BST","GMT+01:00":"BST"})[rawTz]||rawTz;
  return {time:`${value("hour")}:${value("minute")}`,tz};
}
function londonDate(instantValue) {
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(instantValue));
  const value=type=>parts.find(part=>part.type===type)?.value||"";
  return `${value("year")}-${value("month")}-${value("day")}`;
}
function addDays(isoDate,days) {
  const date=new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
}
// One ESPN scoreboard request per date, shared by the results scan and the card events,
// so no date is requested twice. Recent dates use a short cache so new results appear quickly.
function scoreboardLoader() {
  const cache=new Map();
  const recent=addDays(londonDate(Date.now()),-2);
  return date=>{
    if(!cache.has(date))cache.set(date,fetchJson(`${ESPN_SCOREBOARD_URL}?dates=${date.replace(/-/g,"")}`,12000,date>=recent?300:3600));
    return cache.get(date);
  };
}
// --- Results sources --------------------------------------------------------------
// Every results source is converted to the same list of completed matches:
// {date, kickoffAt, home, away, hs, as, homeYellow, awayYellow, homeRed, awayRed, kickoffSource}
function validScore(value) { return Number.isInteger(value)&&value>=0; }

function resultsFromOpenMatchday(csvText) {
  const results=[];
  for(const row of parseCsv(csvText)){
    if(row.ft_home===""||row.ft_away==="")continue;
    const home=canonicalClub(row.home),away=canonicalClub(row.away);
    if(!home||!away)throw new Error(`Unrecognised club in results CSV: ${row.home} / ${row.away}`);
    const hs=numberOrNull(row.ft_home),as=numberOrNull(row.ft_away);
    if(!validScore(hs)||!validScore(as))throw new Error("A completed match contains an invalid score.");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||!/^\d{2}:\d{2}$/.test(row.time))throw new Error(`A completed match has an invalid date/time: ${row.date} ${row.time}`);
    // Open-Matchday kick-off times are UK local time for almost every match (checked against
    // FPL's exact kick-off times), but its newest rows can be an hour ahead until corrected.
    // So the latest matches use ESPN's times, or FPL's when ESPN is down (see getTable).
    results.push({date:row.date,kickoffAt:ukLocalInstant(row.date,row.time),home,away,hs,as,
      homeYellow:numberOrNull(row.home_yellow),awayYellow:numberOrNull(row.away_yellow),homeRed:numberOrNull(row.home_red),awayRed:numberOrNull(row.away_red),
      kickoffSource:"Open-Matchday",sourceCETMinus1Time:row.time});
  }
  return results;
}

function fplTeamNames(bootstrap) {
  const builtIn=seasonContext(bootstrap).season===BUILT_IN_SEASON?Object.entries(FPL_TEAM_IDS_FALLBACK):[];
  const teams=new Map(builtIn.map(([id,name])=>[Number(id),name]));
  for(const team of Array.isArray(bootstrap?.teams)?bootstrap.teams:[]){
    const name=canonicalClub(team.name||"");
    if(name)teams.set(Number(team.id),name);
  }
  return teams;
}

function finishedFplFixtures(fixtures,bootstrap) {
  if(!Array.isArray(fixtures))throw new Error("FPL fixtures had an unexpected format.");
  const teams=fplTeamNames(bootstrap);
  const finished=[];
  for(const fixture of fixtures){
    if(!(fixture.finished||fixture.finished_provisional))continue;
    const home=teams.get(Number(fixture.team_h)),away=teams.get(Number(fixture.team_a));
    if(!home||!away)throw new Error(`Unrecognised FPL club number: ${fixture.team_h} / ${fixture.team_a}`);
    if(!validScore(fixture.team_h_score)||!validScore(fixture.team_a_score)||!Number.isFinite(new Date(fixture.kickoff_time).getTime()))continue;
    finished.push({fixture,home,away});
  }
  return finished;
}

function resultsFromFplFixtures(fixtures,bootstrap) {
  return finishedFplFixtures(fixtures,bootstrap).map(({fixture,home,away})=>{
    const stat=identifier=>(fixture.stats||[]).find(item=>item.identifier===identifier);
    const total=(identifier,side)=>{const item=stat(identifier);return item?(item[side]||[]).reduce((sum,entry)=>sum+Number(entry.value||0),0):null;};
    return {date:londonDate(fixture.kickoff_time),kickoffAt:fixture.kickoff_time,home,away,hs:fixture.team_h_score,as:fixture.team_a_score,
      homeYellow:total("yellow_cards","h"),awayYellow:total("yellow_cards","a"),homeRed:total("red_cards","h"),awayRed:total("red_cards","a"),
      kickoffSource:"FPL"};
  });
}

// FPL records who scored and who was booked in each match, but not the minute.
function cardEventsFromFpl(fixtures,bootstrap) {
  const events=new Map();
  if(!Array.isArray(bootstrap?.elements))return events;
  const names=new Map(bootstrap.elements.map(player=>[player.id,player.web_name||[player.first_name,player.second_name].filter(Boolean).join(" ")]));
  for(const {fixture,home,away} of finishedFplFixtures(fixtures,bootstrap)){
    const entry={home:[],away:[],goals:{home:[],away:[]},complete:false};
    const stat=identifier=>(fixture.stats||[]).find(item=>item.identifier===identifier);
    for(const [identifier,colour] of [["yellow_cards","yellow"],["red_cards","red"]]){
      for(const [side,key] of [["h","home"],["a","away"]]){
        for(const item of stat(identifier)?.[side]||[]){
          for(let count=0;count<Number(item.value||0);count++)entry[key].push([names.get(item.element)||"Player name unavailable",colour,"Minute unavailable"]);
        }
      }
    }
    // An own goal by a home player counts for the away side, and the other way round.
    for(const [identifier,flag,swap] of [["goals_scored","",false],["own_goals","og",true]]){
      for(const [side,key,otherKey] of [["h","home","away"],["a","away","home"]]){
        for(const item of stat(identifier)?.[side]||[]){
          for(let count=0;count<Number(item.value||0);count++)entry.goals[swap?otherKey:key].push([names.get(item.element)||"Player name unavailable","",flag]);
        }
      }
    }
    events.set(`${home}|${away}`,entry);
  }
  return events;
}

// football-data.co.uk gives dates as dd/mm/yyyy and kick-off times in UK local time.
function ukLocalInstant(date,time) {
  let instant=Date.parse(`${date}T${time}:00Z`);
  if(formatUkKickoff(instant).time!==time)instant-=3600000; // British Summer Time
  return new Date(instant).toISOString();
}
function resultsFromFootballData(csvText) {
  const results=[];
  for(const row of parseCsv(csvText)){
    if(!row.HomeTeam||row.FTHG===""||row.FTAG===""||row.FTHG===undefined)continue;
    const home=canonicalClub(row.HomeTeam),away=canonicalClub(row.AwayTeam);
    if(!home||!away)throw new Error(`Unrecognised club in football-data CSV: ${row.HomeTeam} / ${row.AwayTeam}`);
    const day=/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(row.Date||"");
    const time=/^\d{2}:\d{2}$/.test(row.Time||"")?row.Time:"15:00";
    const hs=numberOrNull(row.FTHG),as=numberOrNull(row.FTAG);
    if(!day||!validScore(hs)||!validScore(as))throw new Error("A football-data match has an invalid date or score.");
    const date=`${day[3].length===2?`20${day[3]}`:day[3]}-${day[2]}-${day[1]}`;
    results.push({date,kickoffAt:ukLocalInstant(date,time),home,away,hs,as,
      homeYellow:numberOrNull(row.HY),awayYellow:numberOrNull(row.AY),homeRed:numberOrNull(row.HR),awayRed:numberOrNull(row.AR),
      kickoffSource:"football-data.co.uk"});
  }
  return results;
}

function buildTable(results,{clubs:clubList,season,minResults=1,source,sourceUrl,sourceLastModified=null,extraResults=[]}) {
  const clubs=new Map(clubList.map(club=>[club.name,{...club,mp:0,w:0,d:0,l:0,gf:0,ga:0,gd:0,pts:0}]));
  const matches=[];const seen=new Set();
  const add=(result,resultSource,strict)=>{
    if(!clubs.has(result.home)||!clubs.has(result.away)){
      if(strict)throw new Error(`Unrecognised club in ${source} results: ${clubs.has(result.home)?result.away:result.home}`);
      return;
    }
    // A home/away pairing happens once a season, so it identifies the fixture even if
    // two sources disagree on the date.
    const pair=`${result.home}|${result.away}`;
    if(seen.has(pair)){
      if(strict)throw new Error(`Duplicate completed fixture: ${result.date}|${pair}`);
      return;
    }
    seen.add(pair);
    const kickoff=formatUkKickoff(result.kickoffAt);
    const cards=[result.homeYellow??null,result.awayYellow??null,result.homeRed??null,result.awayRed??null];
    matches.push({date:result.date,time:kickoff.time,home:result.home,away:result.away,hs:result.hs,as:result.as,tz:kickoff.tz,
      sourceCETMinus1Time:result.sourceCETMinus1Time??null,kickoffSource:result.kickoffSource,resultSource,
      homeYellow:cards[0],awayYellow:cards[1],homeRed:cards[2],awayRed:cards[3],cardTotalsAvailable:cards.every(value=>value!==null)});
    const h=clubs.get(result.home),a=clubs.get(result.away),hs=result.hs,as=result.as;
    h.mp++;a.mp++;h.gf+=hs;h.ga+=as;a.gf+=as;a.ga+=hs;
    if(hs>as){h.w++;h.pts+=3;a.l++;}
    else if(as>hs){a.w++;a.pts+=3;h.l++;}
    else{h.d++;a.d++;h.pts++;a.pts++;}
  };
  for(const result of results)add(result,source,true);
  // Completed matches the chosen source has not caught up with yet.
  for(const result of extraResults)add(result,result.resultSource,false);
  if(matches.length<minResults)throw new Error(`${source} has ${matches.length} results, fewer than the ${minResults} expected by now.`);
  for(const team of clubs.values()){
    team.gd=team.gf-team.ga;
    if(team.mp!==team.w+team.d+team.l||team.pts!==3*team.w+team.d)throw new Error(`Standings validation failed for ${team.name}.`);
  }
  matches.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  const teams=[...clubs.values()].sort((a,b)=>b.pts-a.pts||b.gd-a.gd||b.gf-a.gf||a.name.localeCompare(b.name));
  return {season,updatedAt:new Date().toISOString(),source,sourceUrl,sourceLastModified,teams,matches,cardEvents:{},cardEventsSource:"ESPN public match event records",standingsNote:"Standings are recomputed from completed league results. Recent match kickoff times use ESPN (or FPL) timestamps localised to Europe/London. Completed matches not yet in the results source are taken from ESPN (or FPL) until it catches up."};
}

async function getMissingResults(results,loadScoreboard) {
  const existing=new Set(results.map(result=>`${result.home}|${result.away}`));
  const lastDate=results.reduce((latest,result)=>result.date>latest?result.date:latest,"");
  const today=londonDate(Date.now());
  const earliest=addDays(today,-(MAX_RESULT_SCAN_DAYS-1));
  let start=lastDate?addDays(lastDate,-RESULT_GAP_LOOKBACK_DAYS):earliest;
  if(start<earliest)start=earliest;
  const dates=[];
  for(let date=start;date<=today;date=addDays(date,1))dates.push(date);
  const added=[];const failedDates=[];
  const responses=await Promise.allSettled(dates.map(date=>loadScoreboard(date)));
  responses.forEach((response,index)=>{
    if(response.status!=="fulfilled"){failedDates.push({date:dates[index],error:errMessage(response.reason)});return;}
    for(const event of response.value.events||[]){
      const competition=event.competitions?.[0];
      if(!competition)continue;
      const status=competition.status?.type||event.status?.type||{};
      if(status.completed!==true||status.state!=="post"||/POSTPONED|CANCEL|ABANDON|FORFEIT|SUSPEND/i.test(status.name||""))continue;
      const homeSide=competition.competitors?.find(item=>item.homeAway==="home");
      const awaySide=competition.competitors?.find(item=>item.homeAway==="away");
      const home=canonicalClub(homeSide?.team?.displayName||""),away=canonicalClub(awaySide?.team?.displayName||"");
      if(!home||!away||home===away)continue;
      const pair=`${home}|${away}`;
      if(existing.has(pair))continue;
      const hs=Number(homeSide.score),as=Number(awaySide.score);
      if(!validScore(hs)||!validScore(as))continue;
      const kickoffAt=competition.date||event.date;
      if(!Number.isFinite(new Date(kickoffAt).getTime()))continue;
      existing.add(pair);
      added.push({date:londonDate(kickoffAt),kickoffAt,home,away,hs,as,kickoffSource:"ESPN",resultSource:"ESPN"});
    }
  });
  return {matches:added,status:{source:"ESPN",sourceLatestResult:lastDate||null,scanFrom:start,checkedDates:dates.length,failedDates,added:added.map(match=>`${match.date} ${match.home} ${match.hs}-${match.as} ${match.away}`)}};
}

function recentCardDates(matches) {
  const selected=new Map();
  for(const club of new Set(matches.flatMap(match=>[match.home,match.away]))){
    const lastFive=matches.filter(match=>match.home===club||match.away===club)
      .sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).slice(0,5);
    for(const match of lastFive)selected.set(matchKey(match),match);
  }
  return {matches:[...selected.values()],dates:[...new Set([...selected.values()].map(match=>match.date))].sort()};
}
function extractCardEvents(competition,match) {
  const competitors=competition?.competitors||[];
  const homeId=String(competitors.find(item=>item.homeAway==="home")?.id||"");
  const awayId=String(competitors.find(item=>item.homeAway==="away")?.id||"");
  const result={home:[],away:[],goals:{home:[],away:[]},complete:Array.isArray(competition?.details)&&competition?.playByPlayAvailable!==false};
  if(!Array.isArray(competition?.details)){result.complete=false;return result;}
  for(const detail of competition.details){
    const athlete=(detail.athletesInvolved||[]).find(person=>person?.displayName||person?.fullName);
    const teamId=String(detail.team?.id||athlete?.team?.id||"");
    const side=teamId&&teamId===homeId?"home":teamId&&teamId===awayId?"away":null;
    const minute=detail.clock?.displayValue||"Minute unavailable";
    // ESPN credits an own goal to the team that benefits from it.
    if(detail.scoringPlay===true&&detail.shootout!==true){
      if(side)result.goals[side].push([athlete?.displayName||athlete?.fullName||"Goal",minute,detail.ownGoal?"og":detail.penaltyKick?"pen":""]);
      continue;
    }
    const label=String(detail.type?.text||"").toLowerCase();
    const isRed=detail.redCard===true||label.includes("red card");
    const isYellow=!isRed&&(detail.yellowCard===true||label.includes("yellow card"));
    if(!isRed&&!isYellow)continue;
    if(!side){result.complete=false;continue;}
    const player=athlete?.displayName||athlete?.fullName||"Player name unavailable";
    if(!athlete?.displayName&&!athlete?.fullName)result.complete=false;
    result[side].push([player,isRed?"red":"yellow",minute]);
  }
  return result;
}
async function getCardEvents(matches,loadScoreboard) {
  const {matches:targetMatches,dates}=recentCardDates(matches);
  const targetByKey=new Map(targetMatches.map(match=>[matchKey(match),match]));
  const events={};
  let successfulDates=0;const failedDates=[];
  // Keep concurrency moderate. One scoreboard request returns all PL matches on that date.
  for(let index=0;index<dates.length;index+=4){
    const batch=dates.slice(index,index+4);
    const responses=await Promise.allSettled(batch.map(date=>loadScoreboard(date)));
    responses.forEach((response,offset)=>{
      const date=batch[offset];
      if(response.status!=="fulfilled"){failedDates.push({date,error:errMessage(response.reason)});return;}
      successfulDates++;
      for(const event of response.value.events||[]){
        const competition=event.competitions?.[0];
        if(!competition)continue;
        const home=canonicalClub(competition.competitors?.find(item=>item.homeAway==="home")?.team?.displayName||"");
        const away=canonicalClub(competition.competitors?.find(item=>item.homeAway==="away")?.team?.displayName||"");
        const eventDate=String(event.date||competition.date||date).slice(0,10);
        if(!home||!away)continue;
        const key=`${eventDate}|${home}|${away}`;
        const match=targetByKey.get(key);
        if(!match)continue;
        const eventKickoff=competition.date||event.date||competition.startDate;
        if(eventKickoff){
          const localKickoff=formatUkKickoff(eventKickoff);
          match.time=localKickoff.time;
          match.tz=localKickoff.tz;
          match.kickoffSource="ESPN";
        }
        const detail=extractCardEvents(competition,match);
        // A completed match with an empty details array is only complete when ESPN says
        // the play-by-play is available; otherwise the UI will use CSV card totals.
        if(competition.status?.type?.completed!==true)detail.complete=false;
        events[key]=detail;
      }
    });
  }
  return {
    events,
    status:{source:"ESPN",updatedAt:new Date().toISOString(),requestedDates:dates.length,successfulDates,failedDates,matchedFixtures:Object.keys(events).length,requestedFixtures:targetMatches.length}
  };
}
async function getTable() {
  const bootstrap=await fetchJson(FPL_URL,12000,900).catch(()=>null);
  const ctx=seasonContext(bootstrap);
  const minResults=minimumResults(bootstrap,ctx);
  const clubInfo=seasonClubs(ctx,bootstrap);
  // FPL fixtures are only downloaded when they are needed, to keep normal updates light.
  let fixturesPromise=null;
  const loadFplFixtures=()=>fixturesPromise||(fixturesPromise=fetchJson(FPL_FIXTURES_URL,12000,300));
  const sourceStatus=[];
  const resultSources=[
    {name:"Open-Matchday",url:"https://github.com/oladeeayo/open-matchday",load:async()=>{
      const {text,lastModified}=await fetchText(openMatchdayUrl(ctx.code),"text/csv",15000,300);
      return {results:resultsFromOpenMatchday(text),lastModified};
    }},
    {name:"Fantasy Premier League fixtures",url:"https://fantasy.premierleague.com/fixtures",load:async()=>{
      if(seasonContext(bootstrap).season!==ctx.season)throw new Error("FPL is not showing this season.");
      return {results:resultsFromFplFixtures(await loadFplFixtures(),bootstrap),lastModified:null};
    }},
    {name:"football-data.co.uk",url:"https://www.football-data.co.uk/englandm.php",load:async()=>{
      const {text,lastModified}=await fetchText(footballDataUrl(ctx.code),"text/csv,text/plain,*/*",15000,600);
      return {results:resultsFromFootballData(text),lastModified};
    }}
  ];
  // Use the first source that returns a complete, valid season of results.
  let base=null,clubs=clubInfo.clubs;
  for(const source of resultSources){
    try {
      const loaded=await source.load();
      const sourceClubs=clubs||clubsFromResults(loaded.results);
      buildTable(loaded.results,{clubs:sourceClubs,season:ctx.season,minResults,source:source.name,sourceUrl:source.url});
      base={...source,...loaded};clubs=sourceClubs;
      sourceStatus.push({source:source.name,role:"results",ok:true,matches:loaded.results.length,used:true});
      break;
    } catch(error) {sourceStatus.push({source:source.name,role:"results",ok:false,error:errMessage(error)});}
  }
  if(!base)throw new Error(`No results source is available. ${sourceStatus.map(item=>`${item.source}: ${item.error}`).join(" | ")}`);

  // Fill in recent results the chosen source has not added yet: ESPN first, then FPL for
  // anything ESPN could not cover (ESPN unavailable, or a gap older than its scan window).
  const loadScoreboard=scoreboardLoader();
  const missing=await getMissingResults(base.results,loadScoreboard);
  const extras=[...missing.matches];
  const sourceIsFpl=base.name==="Fantasy Premier League fixtures";
  const espnIncomplete=missing.status.failedDates.length>0||(missing.status.sourceLatestResult&&missing.status.sourceLatestResult<missing.status.scanFrom);
  if(!sourceIsFpl&&espnIncomplete&&seasonContext(bootstrap).season===ctx.season){
    try {
      const have=new Set([...base.results,...extras].map(result=>`${result.home}|${result.away}`));
      const fplExtras=resultsFromFplFixtures(await loadFplFixtures(),bootstrap).filter(result=>!have.has(`${result.home}|${result.away}`)).map(result=>({...result,resultSource:"FPL"}));
      extras.push(...fplExtras);
      sourceStatus.push({source:"Fantasy Premier League fixtures",role:"recent results",ok:true,added:fplExtras.length});
    } catch(error) {sourceStatus.push({source:"Fantasy Premier League fixtures",role:"recent results",ok:false,error:errMessage(error)});}
  }
  const table=buildTable(base.results,{clubs,season:ctx.season,minResults,source:base.name,sourceUrl:base.url,sourceLastModified:base.lastModified,extraResults:extras});
  const cards=await getCardEvents(table.matches,loadScoreboard);
  // If ESPN was unavailable for some dates, the latest matches get FPL's goals and bookings
  // (names, no minutes) and FPL's exact kick-off times instead.
  if(cards.status.failedDates.length&&seasonContext(bootstrap).season===ctx.season){
    try {
      const fixtures=await loadFplFixtures();
      const fplCards=cardEventsFromFpl(fixtures,bootstrap);
      const fplKickoffs=new Map(finishedFplFixtures(fixtures,bootstrap).map(({fixture,home,away})=>[`${home}|${away}`,fixture.kickoff_time]));
      let filled=0;
      for(const match of recentCardDates(table.matches).matches){
        const pair=`${match.home}|${match.away}`,key=matchKey(match),backup=fplCards.get(pair);
        if(!cards.events[key]&&backup){cards.events[key]=backup;filled++;}
        if(match.kickoffSource!=="ESPN"&&fplKickoffs.has(pair)){
          const kickoff=formatUkKickoff(fplKickoffs.get(pair));
          match.time=kickoff.time;match.tz=kickoff.tz;match.kickoffSource="FPL";
        }
      }
      cards.status.fplBackupFixtures=filled;
    } catch(error) {cards.status.fplBackupError=errMessage(error);}
  }
  table.cardEvents=cards.events;
  table.cardEventsStatus=cards.status;
  table.recentResultsStatus=missing.status;
  table.sourceStatus=sourceStatus;
  table.clubsSource=clubInfo.clubs?clubInfo.source:"results";
  for(const team of table.teams){
    if(team.badge)team.logo=`https://resources.premierleague.com/premierleague/badges/70/t${team.badge}.png`;
  }
  table.retrievedAt=new Date().toISOString();
  table.updatedAt=table.retrievedAt;
  return table;
}

// --- Top scorers, assists and bookings ------------------------------------------------------
function rankTopSix(sorted,valueOf) {
  let last=null,rank=0;
  return sorted.slice(0,6).map((entry,index)=>{const value=valueOf(entry);if(value!==last)rank=index+1;last=value;return {...entry,rank,value};});
}
function clubLeadersFrom(players) {
  const leaders={};
  for(const player of [...players].sort((a,b)=>b.goals-a.goals||b.assists-a.assists)){
    if(player.goals>0&&!leaders[player.club])leaders[player.club]={name:player.name,goals:player.goals,assists:player.assists};
  }
  return leaders;
}

async function scorersFromFpl() {
  const payload=await fetchJson(FPL_URL,12000,900);
  if(!Array.isArray(payload.teams)||!Array.isArray(payload.elements))throw new Error("Fantasy Premier League player data had an unexpected format.");
  const teamById=new Map(payload.teams.map(team=>[team.id,team]));
  const players=payload.elements.filter(player=>teamById.has(player.team)).map(player=>{
    const team=teamById.get(player.team)||{};
    const fullName=[player.first_name,player.second_name].filter(Boolean).join(" ")||player.web_name||"Unknown player";
    const badge=Number(team.code)||0;
    const photoId=String(player.photo||"").match(/^(\d+)\.(?:jpg|jpeg|png)$/i)?.[1]||"";
    return {
      // The short name players are known by (e.g. "Evanilson"), with the full name kept too.
      name:player.web_name||fullName,fullName,shortName:player.web_name||fullName,
      club:canonicalClub(team.name||"")||team.name||"Unknown club",clubDisplay:team.short_name||team.name||"Unknown",
      short:team.short_name||"",badge,clubBadge:badge?`https://resources.premierleague.com/premierleague/badges/70/t${badge}.png`:"",
      goals:Number(player.goals_scored)||0,assists:Number(player.assists)||0,yellow:Number(player.yellow_cards)||0,red:Number(player.red_cards)||0,minutes:Number(player.minutes)||0,
      image:photoId?`https://resources.premierleague.com/premierleague/photos/players/250x250/p${photoId}.png`:"",
      imageFallback:photoId?`https://resources.premierleague.com/premierleague25/photos/players/110x140/${photoId}.png`:""
    };
  });
  const scorers=rankTopSix(players.filter(p=>p.goals>0).sort((a,b)=>b.goals-a.goals||b.assists-a.assists||a.minutes-b.minutes),p=>p.goals);
  if(scorers.length<6)throw new Error("Fewer than six Premier League players have a recorded goal this season.");
  const assists=rankTopSix(players.filter(p=>p.assists>0).sort((a,b)=>b.assists-a.assists||b.goals-a.goals||a.minutes-b.minutes),p=>p.assists);
  const cards=rankTopSix(players.filter(p=>p.yellow+p.red>0).sort((a,b)=>(b.yellow+b.red)-(a.yellow+a.red)||b.red-a.red||a.minutes-b.minutes),p=>p.yellow+p.red);
  return {source:"Fantasy Premier League public statistics",scorers,assists,cards,clubLeaders:clubLeadersFrom(players)};
}

async function scorersFromEspn() {
  const payload=await fetchJson(ESPN_STATS_URL,12000,900);
  const leadersOf=name=>((Array.isArray(payload?.stats)?payload.stats:[]).find(item=>item.name===name)?.leaders)||[];
  const toItem=leader=>{
    const athlete=leader.athlete||{};
    const text=String(leader.shortDisplayValue||leader.displayValue||"");
    const goals=Number(text.match(/\bG:\s*(\d+)/)?.[1]??NaN),assists=Number(text.match(/\bA:\s*(\d+)/)?.[1]??NaN);
    const clubName=canonicalClub(athlete.team?.displayName||athlete.team?.name||"");
    const club=clubName?clubRecord(clubName):null;
    const badge=club?.badge||0;
    return {
      name:athlete.displayName,fullName:athlete.displayName,shortName:athlete.shortName||athlete.displayName,
      club:clubName||"Unknown club",clubDisplay:club?.short||athlete.team?.abbreviation||"",
      short:club?.short||"",badge,clubBadge:badge?`https://resources.premierleague.com/premierleague/badges/70/t${badge}.png`:absoluteHttpUrl(athlete.team?.logos?.[0]?.href||"","https://a.espncdn.com/"),
      goals:Number.isFinite(goals)?goals:0,assists:Number.isFinite(assists)?assists:0,yellow:0,red:0,
      // ESPN has photos for only some players; the page shows initials when there is none.
      image:/^\d+$/.test(String(athlete.id||""))?`https://a.espncdn.com/i/headshots/soccer/players/full/${athlete.id}.png`:"",
      imageFallback:""
    };
  };
  const goalLeaders=leadersOf("goalsLeaders").filter(leader=>leader.athlete?.displayName&&Number(leader.value)>0).map(leader=>({...toItem(leader),goals:Number(leader.value)}));
  const assistLeaders=leadersOf("assistsLeaders").filter(leader=>leader.athlete?.displayName&&Number(leader.value)>0).map(leader=>({...toItem(leader),assists:Number(leader.value)}));
  const scorers=rankTopSix(goalLeaders,p=>p.goals);
  if(scorers.length<6)throw new Error("ESPN statistics listed fewer than six goalscorers.");
  return {source:"ESPN league statistics",scorers,assists:rankTopSix(assistLeaders,p=>p.assists),cards:[],clubLeaders:clubLeadersFrom(goalLeaders)};
}

async function getScorers() {
  const sourceStatus=[];
  for(const [name,load] of [["Fantasy Premier League",scorersFromFpl],["ESPN",scorersFromEspn]]){
    try {
      const result=await load();
      sourceStatus.push({source:name,ok:true,used:true});
      const retrievedAt=new Date().toISOString();
      return {updatedAt:retrievedAt,retrievedAt,...result,sourceStatus};
    } catch(error) {sourceStatus.push({source:name,ok:false,error:errMessage(error)});}
  }
  throw new Error(`No top-scorer source is available. ${sourceStatus.map(item=>`${item.source}: ${item.error}`).join(" | ")}`);
}

// --- Fixtures and live scores ------------------------------------------------------------
function fixtureItem(kickoffAt,home,away,extra={}) {
  const kickoff=formatUkKickoff(kickoffAt);
  return {date:londonDate(kickoffAt),time:kickoff.time,tz:kickoff.tz,kickoffAt:new Date(kickoffAt).toISOString(),home,away,...extra};
}
async function getFixtures() {
  const sourceStatus=[];
  const bootstrap=await fetchJson(FPL_URL,12000,900).catch(()=>null);
  try {
    if(!Array.isArray(bootstrap?.events))throw new Error("FPL is unavailable.");
    const teams=fplTeamNames(bootstrap);
    // FPL's "future" list leaves out the current round, so that round is requested as well.
    const current=bootstrap.events.find(event=>event.is_current);
    const [currentRound,future]=await Promise.all([
      current?fetchJson(`${FPL_FIXTURES_URL}?event=${current.id}`,12000,300):Promise.resolve([]),
      fetchJson(`${FPL_FIXTURES_URL}?future=1`,12000,900)
    ]);
    const seen=new Set();const fixtures=[];
    for(const fixture of [...currentRound,...future]){
      if(seen.has(fixture.id)||fixture.finished||fixture.finished_provisional||!fixture.kickoff_time)continue;
      seen.add(fixture.id);
      const home=teams.get(Number(fixture.team_h)),away=teams.get(Number(fixture.team_a));
      if(!home||!away)continue;
      fixtures.push(fixtureItem(fixture.kickoff_time,home,away,{round:Number(fixture.event)||null,started:fixture.started===true}));
    }
    if(!fixtures.length&&!future.length)throw new Error("FPL returned no fixtures.");
    fixtures.sort((a,b)=>a.kickoffAt.localeCompare(b.kickoffAt));
    sourceStatus.push({source:"Fantasy Premier League",ok:true,used:true});
    return {updatedAt:new Date().toISOString(),source:"Fantasy Premier League",fixtures,sourceStatus};
  } catch(error) {sourceStatus.push({source:"Fantasy Premier League",ok:false,error:errMessage(error)});}
  // Backup: ESPN's scoreboard for the next two weeks.
  const today=londonDate(Date.now());
  const dates=Array.from({length:14},(_,index)=>addDays(today,index));
  const responses=await Promise.allSettled(dates.map(date=>fetchJson(`${ESPN_SCOREBOARD_URL}?dates=${date.replace(/-/g,"")}`,10000,1800)));
  const fixtures=[];
  for(const response of responses){
    if(response.status!=="fulfilled")continue;
    for(const event of response.value.events||[]){
      const competition=event.competitions?.[0];
      if(!competition||competition.status?.type?.state==="post")continue;
      const home=canonicalClub(competition.competitors?.find(item=>item.homeAway==="home")?.team?.displayName||"");
      const away=canonicalClub(competition.competitors?.find(item=>item.homeAway==="away")?.team?.displayName||"");
      const kickoffAt=competition.date||event.date;
      if(home&&away&&Number.isFinite(new Date(kickoffAt).getTime()))fixtures.push(fixtureItem(kickoffAt,home,away,{round:null,started:competition.status?.type?.state==="in"}));
    }
  }
  if(!fixtures.length&&responses.every(response=>response.status!=="fulfilled"))throw new Error(`No fixtures source is available. ${sourceStatus.map(item=>`${item.source}: ${item.error}`).join(" | ")}`);
  fixtures.sort((a,b)=>a.kickoffAt.localeCompare(b.kickoffAt));
  sourceStatus.push({source:"ESPN scoreboard",ok:true,used:true});
  return {updatedAt:new Date().toISOString(),source:"ESPN scoreboard (next two weeks)",fixtures,sourceStatus};
}

async function getLive() {
  const today=londonDate(Date.now());
  // A separate address from the table's scoreboard requests, so it can use a 30-second cache.
  const payload=await fetchJson(`${ESPN_SCOREBOARD_URL}?dates=${today.replace(/-/g,"")}&limit=50`,10000,30);
  const matches=[];
  for(const event of payload.events||[]){
    const competition=event.competitions?.[0];
    if(!competition)continue;
    const homeSide=competition.competitors?.find(item=>item.homeAway==="home");
    const awaySide=competition.competitors?.find(item=>item.homeAway==="away");
    const home=canonicalClub(homeSide?.team?.displayName||""),away=canonicalClub(awaySide?.team?.displayName||"");
    const kickoffAt=competition.date||event.date;
    if(!home||!away||!Number.isFinite(new Date(kickoffAt).getTime()))continue;
    const status=competition.status||event.status||{};const type=status.type||{};
    const state=type.state==="in"||type.state==="post"?type.state:"pre";
    const details=extractCardEvents(competition,null);
    matches.push({...fixtureItem(kickoffAt,home,away),state,completed:type.completed===true,
      hs:state==="pre"?null:Number(homeSide.score)||0,as:state==="pre"?null:Number(awaySide.score)||0,
      clock:status.displayClock||"",detail:type.shortDetail||type.description||"",
      goals:details.goals,cards:{home:details.home,away:details.away}});
  }
  return {updatedAt:new Date().toISOString(),date:today,source:"ESPN scoreboard",live:matches.some(match=>match.state==="in"),matches};
}

// --- Champions League, Europa League and FA Cup ----------------------------------------------
// One competition per request (/api/cups?c=ucl|uel|fac) to keep each request small. ESPN is the
// only free source that covers all three; if it is down, the page keeps its last saved copy.
const CUPS = {
  ucl:{name:"Champions League",slug:"uefa.champions",table:true,matchdays:8},
  uel:{name:"Europa League",slug:"uefa.europa",table:true,matchdays:8},
  fac:{name:"FA Cup",slug:"eng.fa",table:false}
};
// League phase places: 1-8 go straight to the round of 16, 9-24 play off, 25-36 are out.
const CUP_ZONES = [[8,"r16","Round of 16"],[24,"playoff","Knockout play-offs"],[Infinity,"out","Out"]];
const CUP_STAGE_NAMES = {
  "league phase":["League phase","League"],"knockout round playoffs":["Knockout play-offs","Play-offs"],
  "knockout playoffs":["Knockout play-offs","Play-offs"],"rd of 16":["Round of 16","Last 16"],"round of 16":["Round of 16","Last 16"],
  "quarterfinals":["Quarter-finals","QF"],"semifinals":["Semi-finals","SF"],"final":["Final","Final"],
  "first round":["First round","R1"],"second round":["Second round","R2"],"third round":["Third round","R3"],
  "fourth round":["Fourth round","R4"],"fifth round":["Fifth round","R5"],"sixth round":["Quarter-finals","QF"]
};
function cupStageNames(label) {
  const key=String(label||"").toLowerCase().replace(/[-_]/g," ").replace(/\s+/g," ").trim();
  if(CUP_STAGE_NAMES[key])return CUP_STAGE_NAMES[key];
  const text=key?key[0].toUpperCase()+key.slice(1):"Matches";
  return [text,text];
}
// ESPN gives stage dates as "Sep 8-Jan 27"; shown here as "8 Sep – 27 Jan".
function ukDateRange(detail) {
  const match=/^([A-Z][a-z]{2}) (\d{1,2})(?:-(?:([A-Z][a-z]{2}) )?(\d{1,2}))?$/.exec(String(detail||"").trim());
  if(!match)return String(detail||"");
  const [,m1,d1,m2,d2]=match;
  if(!d2)return `${d1} ${m1}`;
  return !m2||m2===m1?`${d1}–${d2} ${m1}`:`${d1} ${m1} – ${d2} ${m2}`;
}
function addMonths(isoDate,months) {
  const date=new Date(`${isoDate.slice(0,7)}-15T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth()+months);
  return date.toISOString().slice(0,7).replace("-","");
}
function espnImage(href,size) {
  const path=String(href||"").match(/\/i\/[a-z]+logos\/soccer\/[\w-]+\/\d+\.png/i)?.[0];
  if(path)return `https://a.espncdn.com/combiner/i?img=${path}&w=${size}&h=${size}`;
  return href?absoluteHttpUrl(href,"https://a.espncdn.com/"):"";
}
function cupTeam(team) {
  const raw=String(team?.displayName||team?.name||"").trim();
  const name=canonicalClub(raw)||raw||"Unknown";
  const known=KNOWN_CLUBS.find(club=>club.name===name);
  const logo=known?.badge?`https://resources.premierleague.com/premierleague/badges/70/t${known.badge}.png`:espnImage(team?.logo||team?.logos?.[0]?.href,48);
  return {name,short:known?.display||team?.shortDisplayName||raw,abbr:known?.short||team?.abbreviation||"",logo};
}
function cupStageFinder(payload) {
  const entries=payload?.leagues?.[0]?.calendar?.[0]?.entries||[];
  return (kickoffAt,slug)=>{
    const time=Date.parse(kickoffAt);
    const entry=entries.find(item=>time>=Date.parse(item.startDate)&&time<Date.parse(item.endDate));
    return cupStageNames(entry?.label||slug);
  };
}
function cupMatch(event,stageOf) {
  const competition=event?.competitions?.[0];
  const kickoffAt=competition?.date||event?.date;
  const homeSide=competition?.competitors?.find(item=>item.homeAway==="home");
  const awaySide=competition?.competitors?.find(item=>item.homeAway==="away");
  if(!homeSide||!awaySide||!Number.isFinite(new Date(kickoffAt).getTime()))return null;
  const type=competition.status?.type||event.status?.type||{};
  const off=/POSTPONED|CANCEL|ABANDON|SUSPEND|DELAYED/i.test(type.name||"");
  const state=off?"off":type.state==="in"?"in":type.state==="post"?"post":"pre";
  const played=state==="in"||state==="post";
  const home=cupTeam(homeSide.team),away=cupTeam(awaySide.team);
  const [stage,stageShort]=stageOf(kickoffAt,event.season?.slug);
  const details=played?extractCardEvents(competition,null):null;
  const series=competition.series?.competitors||[];
  const aggregate=side=>side.aggregateScore??series.find(item=>String(item.id)===String(side.id))?.aggregateScore??null;
  const note=(competition.notes||[]).map(item=>item.headline||item.text||"").find(Boolean)||"";
  const year=Number(event.season?.year);
  return {...fixtureItem(kickoffAt,home.name,away.name),id:String(event.id||""),stage,stageShort,
    season:Number.isInteger(year)?`${year}-${String(year+1).slice(-2)}`:"",
    leg:Number(competition.leg?.value)||null,state,detail:off?(type.description||"Postponed"):(type.shortDetail||""),clock:competition.status?.displayClock||"",
    homeTeam:home,awayTeam:away,hs:played?Number(homeSide.score)||0:null,as:played?Number(awaySide.score)||0:null,
    homePens:homeSide.shootoutScore??null,awayPens:awaySide.shootoutScore??null,
    homeAgg:aggregate(homeSide),awayAgg:aggregate(awaySide),
    winner:homeSide.advance===true||homeSide.winner===true?"home":awaySide.advance===true||awaySide.winner===true?"away":null,
    note:note.replace(/^(1st|2nd) Leg( - )?/i,"").trim(),
    goals:details?.goals||null,cards:details?{home:details.home,away:details.away}:null};
}
function cupTable(payload) {
  const standings=payload?.children?.[0]?.standings||payload?.standings;
  const entries=Array.isArray(standings?.entries)?standings.entries:[];
  if(!entries.length)return null;
  const rows=entries.map(entry=>{
    const stat=name=>{const item=(entry.stats||[]).find(s=>s.name===name);const value=Number(item?.value??item?.displayValue);return Number.isFinite(value)?value:0;};
    return {rank:stat("rank"),...cupTeam(entry.team),p:stat("gamesPlayed"),w:stat("wins"),d:stat("ties"),l:stat("losses"),
      gf:stat("pointsFor"),ga:stat("pointsAgainst"),gd:stat("pointDifferential"),pts:stat("points")};
  }).sort((a,b)=>a.rank-b.rank);
  rows.forEach((row,index)=>{
    if(!row.rank)row.rank=index+1;
    const zone=rows.length===36?CUP_ZONES.find(([last])=>row.rank<=last):null;
    row.zone=zone?zone[1]:"";
  });
  return {season:String(standings.seasonDisplayName||"").match(/\d{4}-\d{2}/)?.[0]||"",rows,played:Math.max(0,...rows.map(row=>row.p))};
}
// The run of matches next to each other in time (a matchday or round): gaps of up to two days.
function cupBlock(list,fromEnd) {
  const ordered=fromEnd?[...list].reverse():[...list];
  if(!ordered.length)return [];
  const out=[ordered[0]];
  for(const match of ordered.slice(1)){
    const previous=out[out.length-1];
    if(match.stage!==ordered[0].stage||Math.abs(Date.parse(match.date)-Date.parse(previous.date))>2*86400000)break;
    out.push(match);
  }
  return fromEnd?out.reverse():out;
}
function cupBlockLabel(matches,table,upcoming) {
  if(!matches.length)return "";
  const first=matches[0];
  if(first.stage==="League phase"&&table){
    const played=matches.flatMap(match=>[match.home,match.away]).map(name=>table.rows.find(row=>row.name===name)?.p).filter(Number.isFinite);
    if(played.length){
      const number=upcoming?Math.min(...played)+1:Math.max(...played);
      if(number>=1)return `Matchday ${number}`;
    }
  }
  const legs=new Set(matches.map(match=>match.leg).filter(Boolean));
  if(legs.size===1)return `${first.stage} · ${[...legs][0]===1?"first":"second"} legs`;
  return first.stage;
}

async function getCup(key) {
  const cup=CUPS[key];
  if(!cup)throw new Error("Unknown competition. Use c=ucl, uel or fac.");
  const base=`https://site.api.espn.com/apis/site/v2/sports/soccer/${cup.slug}/scoreboard`;
  const today=londonDate(Date.now());
  const sourceStatus=[];
  // The current month changes most, so it is cached for one minute (for live scores).
  const loadMonth=offset=>fetchJson(`${base}?dates=${addMonths(today,offset)}&limit=300`,12000,offset===0?60:offset<0?3600:900)
    .then(payload=>({offset,payload}),error=>{sourceStatus.push({source:`ESPN scoreboard (${addMonths(today,offset)})`,ok:false,error:errMessage(error)});return null;});
  const tablePromise=cup.table?fetchJson(`https://site.api.espn.com/apis/v2/sports/soccer/${cup.slug}/standings`,12000,120)
    .then(cupTable,error=>{sourceStatus.push({source:"ESPN standings",ok:false,error:errMessage(error)});return null;}):Promise.resolve(null);
  const months=(await Promise.all([loadMonth(0),loadMonth(1)])).filter(Boolean);
  if(!months.length)throw new Error(`ESPN ${cup.name} data is unavailable. ${sourceStatus.map(item=>item.error).join(" | ")}`);
  const collect=()=>{
    const byId=new Map();
    for(const {payload} of months){
      const stageOf=cupStageFinder(payload);
      for(const event of payload.events||[]){const match=cupMatch(event,stageOf);if(match)byId.set(match.id||matchKey(match),match);}
    }
    return [...byId.values()].sort((a,b)=>a.kickoffAt.localeCompare(b.kickoffAt));
  };
  const now=Date.now();
  const isResult=match=>match.state==="post";
  const isUpcoming=match=>match.state==="in"||(match.state==="pre"||match.state==="off")&&Date.parse(match.kickoffAt)>now-3*3600000;
  let matches=collect();
  // Look further back or ahead only when the two months above have no results or no fixtures.
  const extra=[];
  if(!matches.some(isResult))extra.push(loadMonth(-1));
  if(!matches.some(isUpcoming))extra.push(loadMonth(2));
  if(extra.length){months.push(...(await Promise.all(extra)).filter(Boolean));matches=collect();}
  const current=months.find(item=>item.offset===0)?.payload||months[0].payload;
  const league=current?.leagues?.[0]||{};
  const season=String(league.season?.displayName||"").match(/\d{4}-\d{2}/)?.[0]||"";
  // Only show a league phase table from the same season as the matches.
  let table=await tablePromise;
  if(table&&season&&table.season&&table.season!==season)table=null;
  const results=cupBlock(matches.filter(isResult),true);
  const upcoming=matches.filter(isUpcoming);
  const fixtures=cupBlock(upcoming,false);
  // When only a few matches are left (e.g. a rearranged tie), the next round is shown as well.
  const later=fixtures.length&&fixtures.length<4?cupBlock(upcoming.slice(fixtures.length),false):[];
  // For second legs still to play, show the first leg's score.
  for(const match of [...fixtures,...later]){
    if(match.leg!==2)continue;
    const first=matches.find(other=>other.leg===1&&other.state==="post"&&other.home===match.away&&other.away===match.home);
    if(first)match.firstLeg={home:first.home,away:first.away,hs:first.hs,as:first.as};
  }
  // The stage being played next (or now) is "current"; ESPN's own stage windows are the fallback.
  const stages=(league.calendar?.[0]?.entries||[]).map(entry=>{
    const [label,short]=cupStageNames(entry.label);
    const start=Date.parse(entry.startDate),end=Date.parse(entry.endDate);
    return {label,short,dates:ukDateRange(entry.detail),state:now>=end?"done":now>=start?"current":"next"};
  });
  const focusMatch=fixtures[0]||results[results.length-1];
  const focus=focusMatch&&focusMatch.season===season?stages.findIndex(stage=>stage.label===focusMatch.stage):-1;
  if(focus>=0)stages.forEach((stage,index)=>{stage.state=index<focus?"done":index===focus?"current":"next";});
  const logos=league.logos||[];
  sourceStatus.push({source:"ESPN scoreboard",ok:true,used:true,months:months.length});
  if(cup.table)sourceStatus.push({source:"ESPN standings",ok:!!table,used:!!table});
  return {
    updatedAt:new Date().toISOString(),key,name:cup.name,source:"ESPN",
    season,
    logo:espnImage(logos.find(item=>(item.rel||[]).includes("default"))?.href||logos[0]?.href,64),
    logoDark:espnImage(logos.find(item=>(item.rel||[]).includes("dark"))?.href||logos[0]?.href,64),
    stages,matchdays:cup.matchdays||null,table,
    results:{label:cupBlockLabel(results,table,false),matches:results},
    fixtures:{label:cupBlockLabel(fixtures,table,true),matches:fixtures},
    later:{label:cupBlockLabel(later,table,true),matches:later},
    live:matches.some(match=>match.state==="in"),sourceStatus
  };
}

// Quick reachability check of every football data source, for troubleshooting.
async function getSourceStatus() {
  const bootstrap=await fetchJson(FPL_URL,10000,60).catch(()=>null);
  const ctx=seasonContext(bootstrap);
  const checks=[
    [`Results (main): Open-Matchday ${ctx.season}`,openMatchdayUrl(ctx.code)],
    ["Results (backup 1): FPL fixtures",FPL_FIXTURES_URL],
    [`Results (backup 2): football-data.co.uk ${ctx.season}`,footballDataUrl(ctx.code)],
    ["Recent results, cards, goals and live scores: ESPN scoreboard",ESPN_SCOREBOARD_URL],
    ["Top scorers, fixtures and crests (main): FPL",FPL_URL],
    ["Top scorers (backup): ESPN statistics",ESPN_STATS_URL],
    ["Champions League, Europa League and FA Cup: ESPN","https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard"]
  ];
  const results=await Promise.all(checks.map(async ([name,url])=>{
    const started=Date.now();
    try {
      const response=await fetchResponse(url,"*/*",10000,60);
      response.body?.cancel();
      return {source:name,ok:true,status:response.status,ms:Date.now()-started};
    } catch(error) {return {source:name,ok:false,error:errMessage(error),ms:Date.now()-started};}
  }));
  return {checkedAt:new Date().toISOString(),version:VERSION,season:ctx.season,allOk:results.every(item=>item.ok),sources:results};
}

export default {
  async fetch(request) {
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers:CORS});
    if(request.method!=="GET")return json({error:"GET requests only."},405);
    const url=new URL(request.url);
    if(url.pathname==="/api/image")return await proxyImage(url);
    if(url.pathname==="/api/openverse-image")return await proxyOpenverseImage(url);
    if(url.pathname==="/health"||url.pathname==="/api/health")return json({status:"ok",service:"premier-league-data",version:VERSION,season:seasonContext(null).season,checkedAt:new Date().toISOString()});
    try {
      if(url.pathname==="/api/table"||url.pathname==="/")return json(await getTable());
      if(url.pathname==="/api/scorers")return json(await getScorers());
      if(url.pathname==="/api/news")return json(await getNews(url.origin));
      if(url.pathname==="/api/fixtures")return json(await getFixtures());
      if(url.pathname==="/api/live")return json(await getLive());
      if(url.pathname==="/api/cups"){
        const key=url.searchParams.get("c")||"";
        if(!key)return json({competitions:Object.entries(CUPS).map(([c,cup])=>({c,name:cup.name,url:`/api/cups?c=${c}`}))});
        return json(await getCup(key));
      }
      if(url.pathname==="/api/sources")return json(await getSourceStatus());
      return json({error:"Not found. Use /health, /api/table, /api/scorers, /api/news, /api/fixtures, /api/live, /api/cups or /api/sources."},404);
    } catch(error) {
      return json({
        error:"The requested football information could not be retrieved.",
        detail:errMessage(error),
        fallback:"The dashboard should continue showing its last validated saved snapshot."
      },502,{"Cache-Control":"no-store"});
    }
  }
};
