/**
 * Premier League data Worker v3.4
 *
 * Endpoints:
 *   GET /health       Worker health/version
 *   GET /api/table    2026/27 standings, completed results and recent card events
 *   GET /api/scorers  Top six league scorers and headshots
 *   GET /api/news     Ten ranked Premier League news stories with image provenance
 *
 * No API key is required. The worker is read-only and returns public football data.
 * Sources: Open-Matchday CSV, ESPN public site endpoints, Fantasy Premier League
 * bootstrap data, BBC Sport and The Guardian RSS. These public feeds are external
 * dependencies and can change without notice; the page keeps a validated snapshot.
 */

const VERSION = "3.4.0";
const SEASON = "2026-27";
const CSV_URL = "https://raw.githubusercontent.com/oladeeayo/open-matchday/master/data/ENG_1_premier-league/results_2627.csv";
const FPL_URL = "https://fantasy.premierleague.com/api/bootstrap-static/";
const ESPN_SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard";
const ESPN_NEWS_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news";
// The results CSV is updated in batches and can be a day or more behind. Completed
// matches that ESPN already has, but the CSV does not, are added from ESPN. The scan
// starts a few days before the CSV's latest result and is capped to stay inside the
// free-plan subrequest limit.
const RESULT_GAP_LOOKBACK_DAYS = 3;
const MAX_RESULT_SCAN_DAYS = 10;
const OPENVERSE_IMAGES_URL = "https://api.openverse.org/v1/images/";
const CLUBS = [
  {name:"Arsenal",display:"Arsenal",short:"ARS",badge:3},
  {name:"Aston Villa",display:"Aston Villa",short:"AVL",badge:7},
  {name:"Bournemouth",display:"Bournemouth",short:"BOU",badge:91},
  {name:"Brentford",display:"Brentford",short:"BRE",badge:94},
  {name:"Brighton",display:"Brighton",short:"BHA",badge:36},
  {name:"Chelsea",display:"Chelsea",short:"CHE",badge:8},
  {name:"Coventry City",display:"Coventry",short:"COV",badge:0},
  {name:"Crystal Palace",display:"Palace",short:"CRY",badge:31},
  {name:"Everton",display:"Everton",short:"EVE",badge:11},
  {name:"Fulham",display:"Fulham",short:"FUL",badge:54},
  {name:"Hull City",display:"Hull",short:"HUL",badge:88},
  {name:"Ipswich Town",display:"Ipswich Town",short:"IPS",badge:40},
  {name:"Leeds United",display:"Leeds",short:"LEE",badge:2},
  {name:"Liverpool",display:"Liverpool",short:"LIV",badge:14},
  {name:"Manchester City",display:"Man City",short:"MCI",badge:43},
  {name:"Manchester United",display:"Man Utd",short:"MUN",badge:1},
  {name:"Newcastle United",display:"Newcastle",short:"NEW",badge:4},
  {name:"Nottingham Forest",display:"Nottm Forest",short:"NFO",badge:17},
  {name:"Sunderland",display:"Sunderland",short:"SUN",badge:56},
  {name:"Tottenham Hotspur",display:"Tottenham",short:"TOT",badge:6}
];
const TEAM_ALIASES = {
  "afc bournemouth":"Bournemouth","bournemouth":"Bournemouth",
  "brighton & hove albion":"Brighton","brighton and hove albion":"Brighton","brighton":"Brighton",
  "coventry":"Coventry City","coventry city":"Coventry City",
  "crystal palace":"Crystal Palace","hull":"Hull City","hull city":"Hull City",
  "ipswich":"Ipswich Town","ipswich town":"Ipswich Town",
  "leeds":"Leeds United","leeds united":"Leeds United",
  "man city":"Manchester City","manchester city":"Manchester City",
  "man utd":"Manchester United","manchester utd":"Manchester United","manchester united":"Manchester United",
  "newcastle":"Newcastle United","newcastle united":"Newcastle United",
  "nott'm forest":"Nottingham Forest","nottingham forest":"Nottingham Forest",
  "spurs":"Tottenham Hotspur","tottenham":"Tottenham Hotspur","tottenham hotspur":"Tottenham Hotspur"
};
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
  const lower=cleaned.toLowerCase();
  if(TEAM_ALIASES[lower])return TEAM_ALIASES[lower];
  return CLUBS.find(c=>c.name.toLowerCase()===lower)?.name || null;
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
  let stories=[...unique.values()].map(item=>({...item,score:scoreStory(item)})).sort((a,b)=>b.score-a.score).slice(0,12);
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

  const retrievedAt=new Date().toISOString();
  return {
    updatedAt:retrievedAt,retrievedAt,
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
        topicBadge:teamCodes.get(topics[index].clubs[0])||CLUBS.find(c=>c.name===topics[index].clubs[0])?.badge||0,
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
function ukKickoff(date,sourceTime) {
  // Open-Matchday documents CSV kickoff times using its fixed CET-1 (UTC+1)
  // convention. Parse with that explicit offset, then localise through the
  // Europe/London rules. For recent matches ESPN's event timestamp below is
  // preferred when present, because the CSV convention is not DST-aware.
  const instant=`${date}T${sourceTime}:00+01:00`;
  return formatUkKickoff(instant);
}
function buildTable(csv,sourceLastModified=null,extraResults=[]) {
  const records=parseCsv(csv);
  const clubs=new Map(CLUBS.map(club=>[club.name,{...club,mp:0,w:0,d:0,l:0,gf:0,ga:0,gd:0,pts:0}]));
  const matches=[];const seen=new Set();
  const tally=(home,away,hs,as)=>{
    const h=clubs.get(home),a=clubs.get(away);
    h.mp++;a.mp++;h.gf+=hs;h.ga+=as;a.gf+=as;a.ga+=hs;
    if(hs>as){h.w++;h.pts+=3;a.l++;}
    else if(as>hs){a.w++;a.pts+=3;h.l++;}
    else{h.d++;a.d++;h.pts++;a.pts++;}
  };
  for(const row of records){
    if(row.ft_home===""||row.ft_away==="")continue;
    const home=canonicalClub(row.home),away=canonicalClub(row.away);
    if(!home||!away)throw new Error(`Unrecognised club in results CSV: ${row.home} / ${row.away}`);
    const hs=numberOrNull(row.ft_home),as=numberOrNull(row.ft_away);
    if(!Number.isInteger(hs)||!Number.isInteger(as)||hs<0||as<0)throw new Error("A completed match contains an invalid score.");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||!/^\d{2}:\d{2}$/.test(row.time))throw new Error(`A completed match has an invalid date/time: ${row.date} ${row.time}`);
    const key=`${row.date}|${home}|${away}`;
    if(seen.has(key))throw new Error(`Duplicate completed fixture: ${key}`);
    seen.add(key);
    const homeYellow=numberOrNull(row.home_yellow),awayYellow=numberOrNull(row.away_yellow),homeRed=numberOrNull(row.home_red),awayRed=numberOrNull(row.away_red);
    const kickoff=ukKickoff(row.date,row.time);
    const match={date:row.date,time:kickoff.time,home,away,hs,as,tz:kickoff.tz,sourceCETMinus1Time:row.time,kickoffSource:"Open-Matchday",homeYellow,awayYellow,homeRed,awayRed,cardTotalsAvailable:[homeYellow,awayYellow,homeRed,awayRed].every(value=>value!==null)};
    matches.push(match);
    tally(home,away,hs,as);
  }
  // Completed matches the CSV has not caught up with yet (see getMissingResults).
  for(const extra of extraResults){
    const key=`${extra.date}|${extra.home}|${extra.away}`;
    if(seen.has(key))continue;
    seen.add(key);
    const kickoff=formatUkKickoff(extra.kickoffAt);
    matches.push({date:extra.date,time:kickoff.time,home:extra.home,away:extra.away,hs:extra.hs,as:extra.as,tz:kickoff.tz,sourceCETMinus1Time:null,kickoffSource:"ESPN",resultSource:"ESPN",homeYellow:null,awayYellow:null,homeRed:null,awayRed:null,cardTotalsAvailable:false});
    tally(extra.home,extra.away,extra.hs,extra.as);
  }
  if(matches.length<50||[...clubs.values()].some(team=>team.mp===0))throw new Error("The results CSV is incomplete; refusing to publish partial standings.");
  for(const team of clubs.values()){
    team.gd=team.gf-team.ga;
    if(team.mp!==team.w+team.d+team.l||team.pts!==3*team.w+team.d)throw new Error(`Standings validation failed for ${team.name}.`);
  }
  matches.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  const teams=[...clubs.values()].sort((a,b)=>b.pts-a.pts||b.gd-a.gd||b.gf-a.gf||a.name.localeCompare(b.name));
  return {season:SEASON,updatedAt:new Date().toISOString(),source:"Open-Matchday",sourceUrl:"https://github.com/oladeeayo/open-matchday",sourceLastModified,teams,matches,cardEvents:{},cardEventsSource:"ESPN public match event records",standingsNote:"Standings are recomputed from completed league results. Recent match kickoff times prefer ESPN event timestamps localised to Europe/London; the CSV fallback uses the source fixed CET-1 convention. Completed matches not yet in the results CSV are taken from ESPN until the CSV catches up."};
}

async function getMissingResults(csvText,loadScoreboard) {
  const existing=new Set();let lastDate="";
  for(const row of parseCsv(csvText)){
    if(row.ft_home===""||row.ft_away==="")continue;
    // A home/away pairing happens once a season, so it identifies the fixture even if
    // the two sources disagree on the date.
    existing.add(`${canonicalClub(row.home)}|${canonicalClub(row.away)}`);
    if(row.date>lastDate)lastDate=row.date;
  }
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
      if(!Number.isInteger(hs)||!Number.isInteger(as)||hs<0||as<0)continue;
      const kickoffAt=competition.date||event.date;
      if(!Number.isFinite(new Date(kickoffAt).getTime()))continue;
      existing.add(pair);
      added.push({date:londonDate(kickoffAt),kickoffAt,home,away,hs,as});
    }
  });
  return {matches:added,status:{source:"ESPN",csvLatestResult:lastDate||null,checkedDates:dates.length,failedDates,added:added.map(match=>`${match.date} ${match.home} ${match.hs}-${match.as} ${match.away}`)}};
}

function recentCardDates(matches) {
  const selected=new Map();
  for(const club of CLUBS){
    const lastFive=matches.filter(match=>match.home===club.name||match.away===club.name)
      .sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).slice(0,5);
    for(const match of lastFive)selected.set(matchKey(match),match);
  }
  return {matches:[...selected.values()],dates:[...new Set([...selected.values()].map(match=>match.date))].sort()};
}
function extractCardEvents(competition,match) {
  const competitors=competition?.competitors||[];
  const homeId=String(competitors.find(item=>item.homeAway==="home")?.id||"");
  const awayId=String(competitors.find(item=>item.homeAway==="away")?.id||"");
  const result={home:[],away:[],complete:Array.isArray(competition?.details)&&competition?.playByPlayAvailable!==false};
  if(!Array.isArray(competition?.details)){result.complete=false;return result;}
  for(const detail of competition.details){
    const label=String(detail.type?.text||"").toLowerCase();
    const isRed=detail.redCard===true||label.includes("red card");
    const isYellow=!isRed&&(detail.yellowCard===true||label.includes("yellow card"));
    if(!isRed&&!isYellow)continue;
    const athlete=(detail.athletesInvolved||[]).find(person=>person?.displayName||person?.fullName);
    const teamId=String(detail.team?.id||athlete?.team?.id||"");
    const side=teamId&&teamId===homeId?"home":teamId&&teamId===awayId?"away":null;
    if(!side){result.complete=false;continue;}
    const player=athlete?.displayName||athlete?.fullName||"Player name unavailable";
    const minute=detail.clock?.displayValue||"Minute unavailable";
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
  const fplPromise=fetchJson(FPL_URL,12000,900).catch(()=>null);
  const {text,lastModified}=await fetchText(CSV_URL,"text/csv",15000,300);
  const loadScoreboard=scoreboardLoader();
  const missing=await getMissingResults(text,loadScoreboard);
  const table=buildTable(text,lastModified,missing.matches);
  const [cards,fpl]=await Promise.all([
    getCardEvents(table.matches,loadScoreboard),
    fplPromise
  ]);
  table.cardEvents=cards.events;
  table.cardEventsStatus=cards.status;
  table.recentResultsStatus=missing.status;

  // Use the current official FPL team codes for badge URLs rather than relying
  // on a manually-maintained list (newly promoted clubs may otherwise be 0).
  if(Array.isArray(fpl?.teams)){
    const fplByName=new Map();
    for(const sourceTeam of fpl.teams){
      const canonical=canonicalClub(sourceTeam.name||sourceTeam.short_name||"");
      const code=Number(sourceTeam.code)||0;
      if(canonical&&code)fplByName.set(canonical,{code,name:sourceTeam.name});
    }
    for(const team of table.teams){
      const match=fplByName.get(team.name);
      if(match){
        team.badge=match.code;
        team.logo=`https://resources.premierleague.com/premierleague/badges/70/t${match.code}.png`;
      }
    }
  }
  table.retrievedAt=new Date().toISOString();
  table.updatedAt=table.retrievedAt;
  return table;
}

async function getScorers() {
  const payload=await fetchJson(FPL_URL,12000,900);
  if(!Array.isArray(payload.teams)||!Array.isArray(payload.elements))throw new Error("Fantasy Premier League player data had an unexpected format.");
  const teamById=new Map(payload.teams.map(team=>[team.id,team]));
  const players=payload.elements.filter(player=>Number(player.goals_scored)>0&&teamById.has(player.team))
    .sort((a,b)=>Number(b.goals_scored)-Number(a.goals_scored)||Number(b.assists)-Number(a.assists)||Number(a.minutes)-Number(b.minutes));
  const scorers=players.slice(0,6);let lastGoals=null,rank=0;
  const list=scorers.map((player,index)=>{
    const team=teamById.get(player.team)||{};const goals=Number(player.goals_scored);
    if(goals!==lastGoals)rank=index+1;lastGoals=goals;
    const name=[player.first_name,player.second_name].filter(Boolean).join(" ")||player.web_name||"Unknown player";
    const badge=Number(team.code)||0;
    const photoId=String(player.photo||"").match(/^(\d+)\.(?:jpg|jpeg|png)$/i)?.[1]||"";
    return {
      rank,name,shortName:player.web_name||name,club:team.name||"Unknown club",clubDisplay:team.short_name||team.name||"Unknown",
      short:team.short_name||"",badge,clubBadge:badge?`https://resources.premierleague.com/premierleague/badges/70/t${badge}.png`:"",
      goals,image:photoId?`https://resources.premierleague.com/premierleague/photos/players/250x250/p${photoId}.png`:"",
      imageFallback:photoId?`https://resources.premierleague.com/premierleague25/photos/players/110x140/${photoId}.png`:""
    };
  });
  if(list.length<6)throw new Error("Fewer than six Premier League players have a recorded goal this season.");
  const retrievedAt=new Date().toISOString();
  return {updatedAt:retrievedAt,retrievedAt,source:"Fantasy Premier League public statistics",scorers:list};
}

export default {
  async fetch(request) {
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers:CORS});
    if(request.method!=="GET")return json({error:"GET requests only."},405);
    const url=new URL(request.url);
    if(url.pathname==="/api/image")return await proxyImage(url);
    if(url.pathname==="/api/openverse-image")return await proxyOpenverseImage(url);
    if(url.pathname==="/health"||url.pathname==="/api/health")return json({status:"ok",service:"premier-league-data",version:VERSION,season:SEASON,checkedAt:new Date().toISOString()});
    try {
      if(url.pathname==="/api/table"||url.pathname==="/")return json(await getTable());
      if(url.pathname==="/api/scorers")return json(await getScorers());
      if(url.pathname==="/api/news")return json(await getNews(url.origin));
      return json({error:"Not found. Use /health, /api/table, /api/scorers, /api/news or /api/image."},404);
    } catch(error) {
      return json({
        error:"The requested football information could not be retrieved.",
        detail:errMessage(error),
        fallback:"The dashboard should continue showing its last validated saved snapshot."
      },502,{"Cache-Control":"no-store"});
    }
  }
};
