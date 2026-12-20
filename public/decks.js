// The server deals stable IDs before shuffling. Give each physical card its own
// atlas slot, even when it has the same effect as another card.
const deckTitles = {
  stars: [
    "Veshra", "Kordax Rift", "Cryssar Keep", "Veluun Reach",
    "Ithryl Shrine", "Avelis Court", "Oraya Prime", "Vael Spire",
    "Mordek Forge", "Koruun Light", "Sethar Relay", "Kharrax Hold",
    "Rhuun Mines", "Draxos Docks", "Solari Sanctum", "Aurion Prime",
    "Zelara Watch", "Virel Temple", "Ossara Falls", "Taevon Crown",
    "Lyris Zenith", "Nymar Bay", "Skell Express", "Vossik Cargo",
    "Tarn Skyrail", "Nyx Runner", "Orvex Core", "Pelara Tide",
    "Veyr & Nox", "Krell Line", "Arkon Volt", "Yssar Pass",
    "Thar & Iss", "Oryn Nebula", "Velis Sail", "Zarek Comet",
    "Kessari Sun", "Nova Breach", "Prism of Vyr", "Corsair Raid",
    "Vault Raiders", "Ion Barrier", "Rift Dodge", "Aegis Guard",
    "Gem Smuggler", "Hex Crawler", "Spy Cylinder", "Void Runners",
    "Kesh Traders", "Dock Hustle", "Guild Bounty", "Empire Toll",
    "Vex Enforcer", "Senate Gala", "Fleet Jubilee", "Pilot Toast",
    "Wreck Diver", "Orbital Drop", "Krynite Rush", "Red Courier",
    "Ion Reserve", "Xanthu Cache", "Oris Accord", "Solar Derby",
    "Nymar Pearl", "Sun Skimmer", "Vesh Habitat", "Rift Roost",
    "Yssar Dome", "Regent Halo", "Oryn Suites", "Twin Talons",
    "Dual Flux", "Virel Tribute", "Lyris Yield", "Flare Tithe",
    "Empire Levy", "Oraya Customs", "Solar Passage", "Krynite Claim",
    "Vesh Caravan", "Grid Tribute", "Krell Tariff", "Throne Tithe",
    "Fleet Duty", "Astral Charter"
  ],
  realms: [
    "Reedhollow", "Oakwick", "Isenholt", "Aelith Quay",
    "Gullwatch", "Rosemere", "Liraen Tor", "Petalfen",
    "Cinderkeep", "Kharven Delve", "Marigold Weald", "Dunscar",
    "Vaeril Stone", "Scarlet Firth", "Solvar Spire", "Aurum Way",
    "Honeywold", "Ferncombe", "Ithra's Arch", "Pinegarth",
    "Vaelin Crest", "Moonsund", "Northwyke", "Dawnfell",
    "Briarspan", "Evensail", "Tharn Forge", "Weirhelm",
    "Stag of Nyth", "Briarwain", "Drok's Engine", "Iceward",
    "Frostmaw", "Emberveil", "Fox of Leth", "Rauth Mane",
    "Sunskeld", "Iriel Wyrm", "Elderspark", "Khazren Raid",
    "Veyr's Crown", "Haldric Ward", "Rimewall", "Sundering",
    "Rook of Arl", "Thistlejack", "Nyr's Veil", "Mirror Oath",
    "Steel Troth", "Twainroads", "Earl's Levy", "Toll of Karn",
    "Oathgeld", "Barleywake", "Luma's Feast", "Skaldnight",
    "Durn's Lode", "Pearl of Lys", "Enna's Gift", "Wyrmgold",
    "Ranger's Due", "Giltfall", "Saffron Tide", "Orven's Cache",
    "Victor's Mark", "Alder Gold", "Hearthwick", "Mossburrow",
    "Stonecroft", "Crown & Hart", "Thanehall", "Twin Diadems",
    "Pyres of Vor", "Sylvan Tithe", "Lakegeld", "Sunpriest Due",
    "Ashen Vow", "Rosegate Toll", "Spice of Mir", "Rimepass",
    "Brookpence", "Ironspan Fee", "Weir Tribute", "Vard's Claim",
    "Oath of Sarn", "Eldermarch"
  ],
  magic: [
    "Wickwand's", "Hootwick Mews", "Rimeford Arch", "Frostfen Quay",
    "Rime Chapel", "Briarspell", "Feyrose Spire", "Mallow Court",
    "Gourd & Hex", "Brasswick", "Wispwick Lane", "Drakegate",
    "Claret Hall", "Firebird Roost", "Solstice Yard", "Aurum Stacks",
    "Sunpip Glass", "Fernwick Hut", "Ivywold Keep", "Whisper Oak",
    "Astral Spire", "Moonmere", "Rimefell Rail", "Dawnwick Halt",
    "Wyrm Viaduct", "Skybound Rail", "Storm Crucible", "Spellmill",
    "Jade Rift", "Bramble Line", "Cog Junction", "Frost Station",
    "Winter Door", "Emberwing", "Flame Elixir", "Sunblade",
    "Solar Lion", "Prism Gate", "Aurora Quill", "Vault Hex",
    "Keep Snatcher", "Stormward", "Violet Veil", "Griffin Guard",
    "Crookbeak", "Nimblehex", "Foxglove Jinx", "Key Switch",
    "Wand Switch", "Potion Trade", "Bursar's Dues", "Tithe Scales",
    "Hungry Ledger", "Starfall Eve", "Bramble Feast", "Moon Masque",
    "Owl Post", "Golden Falls", "Wish Fountain", "Lost Coffer",
    "Gold Bloom", "Hat Trick", "Jade Bounty", "Lucky Catch",
    "Gold Brew", "Nest Egg", "Brew Cottage", "Spore House",
    "Canopy Hut", "Spire Inn", "Cascade Lodge", "Mirror Gold",
    "Twin Hours", "Jade Toll", "Ocean Dues", "Velvet Tax",
    "Dragon Toll", "Petal Dues", "Lantern Toll", "Frost Coffer",
    "Ice Levy", "Fare Due", "Track Tax", "Prism Chest",
    "Spectrum Toll", "Iris Tribute"
  ]
};
const currencies = { stars: 'Star Credits', realms: 'Gold Crowns', magic: 'Moon Marks' };
// The tutorial and home fan use synthetic cards instead of shuffled IDs.
const propertyNames = [
  'Mudlark Lane', 'Cobble Row',
  'Seaside Walk', 'Harbor View', 'Gull Street',
  'Rose Court', 'Peony Place', 'Blossom Avenue',
  'Ember Road', 'Copper Way', 'Marigold Street',
  'Cardinal Blvd', 'Ruby Square', 'Scarlet Strand',
  'Sunburst Avenue', 'Goldleaf Row', 'Lemon Grove',
  'Fernwood Drive', 'Ivy Terrace', 'Evergreen Park',
  'Sapphire Heights', 'Midnight Bay',
  'North Line', 'East Line', 'South Line', 'West Line',
  'Power Works', 'Water Works'
];
const previewIDs = {
  dealbreaker: 59, nope: 61, sly: 64, birthday: 73, passgo: 76, ypay2: 77,
  yrent: 93, ywild: 53, wild: 55
};
function artSlot(c) {
  const id = c.artId || c.id || '';
  const standard = /^c\d+$/.test(id);
  const number = standard ? Number(id.slice(1)) :
    previewIDs[id] ?? previewIDs[c.action || c.name] ?? previewIDs[c.type];
  // Ten currency scenes occupy the last ten tiles after the 86 named cards.
  if (c.type === 'money') return 86 + (standard ? number : c.value) % 10;
  if (c.type === 'prop' && !standard) return Math.max(0, propertyNames.indexOf(c.name));
  return number >= 20 && number <= 105 ? number - 20 : 0;
}

// Copies of an action card share one illustration (every Payday looks the same),
// and each money value has its own scene. Properties, Rent and Wild cards keep a
// different picture on every card. ART_CHOICE holds the picture picked for each
// group per deck theme (made with tools/art-chooser.html); a group with no
// pick falls back to each card's own tile.
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const ART_GROUPS = [
  ['a:passgo', 'Payday', range(76, 85)], ['a:nope', 'Nope!', range(61, 63)],
  ['a:dealbreaker', 'Heist', [59, 60]], ['a:sly', 'Swipe', range(64, 66)],
  ['a:forced', 'Swap', range(67, 69)], ['a:debt', 'Collect', range(70, 72)],
  ['a:birthday', 'Party Time', range(73, 75)], ['a:doublerent', 'Double Up', [91, 92]],
  ['a:house', 'House', range(86, 88)], ['a:hotel', 'Hotel', [89, 90]],
  // Money cards can use any of the ten currency scenes.
  ...[1, 2, 3, 4, 5, 10].map(v => ['m' + v, v + 'M money', range(0, 9), true])
].map(([key, label, ids, money]) => ({ key, label, slots: ids.map(i => money ? 86 + i : i - 20) }));
// Each money value gets its own currency scene, richer as the value climbs.
const ART_CHOICE = {
  stars: {
    m1: 89, m2: 91, m3: 94, m4: 88, m5: 87, m10: 90,   // coin in hand, coin stacks, energy cell, gems, gold bars, vault
    'a:passgo': 57, 'a:nope': 41, 'a:dealbreaker': 39, 'a:sly': 45, 'a:forced': 49,  // Orbital Drop, Ion Barrier, Corsair Raid, Hex Crawler, Dock Hustle
    'a:debt': 50, 'a:birthday': 53, 'a:doublerent': 71, 'a:house': 66, 'a:hotel': 69 // Guild Bounty, Senate Gala, Twin Talons, Vesh Habitat, Regent Halo
  },
  realms: { m1: 86, m2: 88, m3: 90, m4: 94, m5: 93, m10: 92 }, // copper stag, silver hawks, jade, amber, coin purse, crown coin
  magic: { m1: 86, m2: 87, m3: 88, m4: 93, m5: 94, m10: 95 }   // owl copper, moon silver, phoenix gold, necklace, gold bars, treasure vault
};
function artGroup(c) {
  if (c.type === 'money') return 'm' + c.value;
  if (c.type === 'action') return 'a:' + c.action;
  return null;
}
function pickedSlot(c, picks) {
  const slot = artSlot(c), key = artGroup(c), want = picks && key ? picks[key] : null;
  const group = want == null ? null : ART_GROUPS.find(g => g.key === key);
  return group && group.slots.includes(want) && (key[0] === 'm' || group.slots.includes(slot)) ? want : slot;
}

// Keep the catalog usable in the deck consistency test.
if (typeof module !== 'undefined') module.exports = { deckTitles, currencies, artSlot, propertyNames, ART_GROUPS, ART_CHOICE, artGroup, pickedSlot };
