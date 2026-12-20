// Short code and primary colour per team, keyed by the full name The Odds API uses.
// Unknown teams (renames, new leagues) fall back to initials on a neutral badge.
const TABLE = `
Arizona Cardinals|ARI|#97233f;Atlanta Falcons|ATL|#a71930;Baltimore Ravens|BAL|#241773;Buffalo Bills|BUF|#00338d;
Carolina Panthers|CAR|#0085ca;Chicago Bears|CHI|#c83803;Cincinnati Bengals|CIN|#fb4f14;Cleveland Browns|CLE|#ff3c00;
Dallas Cowboys|DAL|#041e42;Denver Broncos|DEN|#fb4f14;Detroit Lions|DET|#0076b6;Green Bay Packers|GB|#203731;
Houston Texans|HOU|#03202f;Indianapolis Colts|IND|#002c5f;Jacksonville Jaguars|JAX|#006778;Kansas City Chiefs|KC|#e31837;
Las Vegas Raiders|LV|#a5acaf;Los Angeles Chargers|LAC|#0080c6;Los Angeles Rams|LAR|#003594;Miami Dolphins|MIA|#008e97;
Minnesota Vikings|MIN|#4f2683;New England Patriots|NE|#002244;New Orleans Saints|NO|#d3bc8d;New York Giants|NYG|#0b2265;
New York Jets|NYJ|#125740;Philadelphia Eagles|PHI|#004c54;Pittsburgh Steelers|PIT|#ffb612;San Francisco 49ers|SF|#aa0000;
Seattle Seahawks|SEA|#002244;Tampa Bay Buccaneers|TB|#d50a0a;Tennessee Titans|TEN|#4b92db;Washington Commanders|WSH|#5a1414;
Atlanta Hawks|ATL|#e03a3e;Boston Celtics|BOS|#007a33;Brooklyn Nets|BKN|#777d84;Charlotte Hornets|CHA|#1d1160;
Chicago Bulls|CHI|#ce1141;Cleveland Cavaliers|CLE|#860038;Dallas Mavericks|DAL|#00538c;Denver Nuggets|DEN|#0e2240;
Detroit Pistons|DET|#c8102e;Golden State Warriors|GSW|#1d428a;Houston Rockets|HOU|#ce1141;Indiana Pacers|IND|#002d62;
Los Angeles Clippers|LAC|#c8102e;Los Angeles Lakers|LAL|#552583;Memphis Grizzlies|MEM|#5d76a9;Miami Heat|MIA|#98002e;
Milwaukee Bucks|MIL|#00471b;Minnesota Timberwolves|MIN|#0c2340;New Orleans Pelicans|NOP|#0c2340;New York Knicks|NYK|#f58426;
Oklahoma City Thunder|OKC|#007ac1;Orlando Magic|ORL|#0077c0;Philadelphia 76ers|PHI|#006bb6;Phoenix Suns|PHX|#e56020;
Portland Trail Blazers|POR|#e03a3e;Sacramento Kings|SAC|#5a2d81;San Antonio Spurs|SAS|#8a8d8f;Toronto Raptors|TOR|#ce1141;
Utah Jazz|UTA|#4e008e;Washington Wizards|WAS|#002b5c;
Arizona Diamondbacks|ARI|#a71930;Athletics|ATH|#003831;Oakland Athletics|OAK|#003831;Atlanta Braves|ATL|#ce1141;
Baltimore Orioles|BAL|#df4601;Boston Red Sox|BOS|#bd3039;Chicago Cubs|CHC|#0e3386;Chicago White Sox|CWS|#27251f;
Cincinnati Reds|CIN|#c6011f;Cleveland Guardians|CLE|#e31937;Colorado Rockies|COL|#333366;Detroit Tigers|DET|#0c2340;
Houston Astros|HOU|#eb6e1f;Kansas City Royals|KC|#004687;Los Angeles Angels|LAA|#ba0021;Los Angeles Dodgers|LAD|#005a9c;
Miami Marlins|MIA|#00a3e0;Milwaukee Brewers|MIL|#12284b;Minnesota Twins|MIN|#002b5c;New York Mets|NYM|#ff5910;
New York Yankees|NYY|#0c2340;Philadelphia Phillies|PHI|#e81828;Pittsburgh Pirates|PIT|#fdb827;San Diego Padres|SD|#2f241d;
San Francisco Giants|SF|#fd5a1e;Seattle Mariners|SEA|#005c5c;St. Louis Cardinals|STL|#c41e3a;Tampa Bay Rays|TB|#092c5c;
Texas Rangers|TEX|#003278;Toronto Blue Jays|TOR|#134a8e;Washington Nationals|WSH|#ab0003;
Anaheim Ducks|ANA|#f47a38;Boston Bruins|BOS|#fcb514;Buffalo Sabres|BUF|#003087;Calgary Flames|CGY|#c8102e;
Carolina Hurricanes|CAR|#cc0000;Chicago Blackhawks|CHI|#cf0a2c;Colorado Avalanche|COL|#6f263d;Columbus Blue Jackets|CBJ|#002654;
Dallas Stars|DAL|#006847;Detroit Red Wings|DET|#ce1126;Edmonton Oilers|EDM|#ff4c00;Florida Panthers|FLA|#c8102e;
Los Angeles Kings|LA|#a2aaad;Minnesota Wild|MIN|#154734;Montréal Canadiens|MTL|#af1e2d;Montreal Canadiens|MTL|#af1e2d;
Nashville Predators|NSH|#ffb81c;New Jersey Devils|NJ|#ce1126;New York Islanders|NYI|#00539b;New York Rangers|NYR|#0038a8;
Ottawa Senators|OTT|#c52032;Philadelphia Flyers|PHI|#f74902;Pittsburgh Penguins|PIT|#fcb514;San Jose Sharks|SJ|#006d75;
Seattle Kraken|SEA|#99d9d9;St Louis Blues|STL|#002f87;St. Louis Blues|STL|#002f87;Tampa Bay Lightning|TB|#002868;
Toronto Maple Leafs|TOR|#00205b;Utah Hockey Club|UTA|#71afe5;Utah Mammoth|UTA|#71afe5;Vancouver Canucks|VAN|#00205b;
Vegas Golden Knights|VGK|#b4975a;Washington Capitals|WSH|#c8102e;Winnipeg Jets|WPG|#041e42`;

const TEAMS = new Map(
  TABLE.split(';').map((row) => {
    const [name, code, color] = row.trim().split('|');
    return [name, { code, color }] as const;
  }),
);

export function team(name: string) {
  return TEAMS.get(name) ?? { code: name.split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase(), color: '#3a3a3a' };
}

const TWO_WORD = /(Red Sox|White Sox|Blue Jays|Trail Blazers|Maple Leafs|Golden Knights|Red Wings|Blue Jackets|Hockey Club)$/;

// "Kansas City Chiefs" -> "Chiefs": the part people say out loud.
export const nickname = (name: string) => (TEAMS.has(name) ? TWO_WORD.exec(name)?.[1] ?? name.split(' ').slice(-1)[0] : name);

// ESPN logo leagues for our Odds API sport keys. CFB has no code-based logo URL, so it keeps the colour disc.
const ESPN_LEAGUE: Record<string, string> = { americanfootball_nfl: 'nfl', basketball_nba: 'nba', baseball_mlb: 'mlb', icehockey_nhl: 'nhl' };
// Where ESPN's logo code differs from ours (lowercased).
const ESPN_CODE: Record<string, Record<string, string>> = {
  nba: { gsw: 'gs', nop: 'no', nyk: 'ny', sas: 'sa', uta: 'utah', was: 'wsh' },
  mlb: { cws: 'chw' },
  nhl: { uta: 'utah' },
};

// Team logo from ESPN's CDN, or null when we have no mapping (unknown team, CFB).
export function logoUrl(name: string, sport: string): string | null {
  const league = ESPN_LEAGUE[sport];
  const known = TEAMS.get(name);
  if (!league || !known) return null;
  const code = known.code.toLowerCase();
  return `https://a.espncdn.com/i/teamlogos/${league}/500/${ESPN_CODE[league]?.[code] ?? code}.png`;
}
