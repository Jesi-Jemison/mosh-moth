// Owner-approved monitoring candidates in docs/DISCOVERY_AUTOMATION.md.
// Add verified metadata separately. Inclusion does not enable monitoring.
const candidates = [
  ['vanguard', 'The Vanguard'],
  ['hordern-pavilion', 'Hordern Pavilion'],
  ['metro-theatre', 'Metro Theatre'],
  ['enmore-theatre', 'Enmore Theatre'],
  ['state-theatre', 'State Theatre'],
  ['factory-theatre', 'Factory Theatre'],
  ['olympic-park-arena', 'Afterpay Arena'],
  ['icc-sydney-theatre', 'TikTok Entertainment Centre'],
  ['lazybones-lounge', 'Lazybones Lounge'],
  ['metro-social', 'Metro Social'],
  ['chippo-hotel', 'The Chippo Hotel'],
  ['crowbar-sydney', 'Crowbar Sydney'],
  ['lansdowne', 'The Lansdowne'],
  ['oxford-art-factory', 'Oxford Art Factory'],
  ['manning-bar', 'Manning Bar'],
  ['liberty-hall', 'Liberty Hall'],
  ['roundhouse', 'Roundhouse'],
  ['duke-of-enmore', 'The Duke of Enmore'],
  ['red-rattler', 'The Red Rattler'],
  ['petersham-bowling-club', 'Petersham Bowling Club'],
  ['sydney-opera-house', 'Sydney Opera House'],
  ['accor-stadium', 'Accor Stadium'],
  ['city-recital-hall', 'City Recital Hall'],
  ['moshpit-bar', 'MoshPit Bar'],
  ['lady-hampshire', 'The Lady Hampshire']
];

const verified = {
  'enmore-theatre': {
    status: 'active', areas: ['Newtown', 'Enmore'], address: '118–132 Enmore Road, Newtown NSW 2042',
    website: 'https://www.enmoretheatre.com.au/', visit: 'https://www.enmoretheatre.com.au/visit/',
    transport: 'https://www.enmoretheatre.com.au/visit/getting-here/',
    parking: 'https://www.enmoretheatre.com.au/visit/parking-at-the-enmore/'
  },
  'factory-theatre': {
    status: 'active', areas: ['Marrickville'], address: '105 Victoria Road, Marrickville NSW',
    website: 'https://www.factorytheatre.com.au/', visit: 'https://www.factorytheatre.com.au/visit/',
    events: 'https://www.factorytheatre.com.au/event/', aliases: ['The Factory Theatre']
  },
  'olympic-park-arena': {
    status: 'active', areas: ['Sydney Olympic Park'], address: '19 Edwin Flack Avenue, Sydney Olympic Park NSW 2127',
    website: 'https://afterpayarena.com.au/', visit: 'https://afterpayarena.com.au/Venue-Information/Location',
    aliases: ['Qudos Bank Arena'], source: 'https://afterpayarena.com.au/frequently-asked-questions-p'
  },
  'icc-sydney-theatre': {
    status: 'active', aliases: ['ICC Sydney Theatre'],
    source: 'https://iccsydney.com.au/news/icc-sydney-theatre-becomes-tiktok-entertainment-centre/'
  },
  'metro-social': {
    parentId: 'registered:metro-theatre', website: 'https://www.metrotheatre.com.au/about/metro-social/',
    floorPlan: 'https://www.metrotheatre.com.au/wp-content/uploads/sites/12/2023/05/MET2304_Metro-Social-Production-Specs_02.pdf'
  },
  'moshpit-bar': {
    status: 'closed', areas: ['Erskineville'], address: '640–644 King Street, Erskineville NSW 2043',
    source: 'https://sydneymusic.net/gig-guide/venues/moshpit-bar'
  },
  'lady-hampshire': {
    status: 'inactive', areas: ['Camperdown'], address: '91 Parramatta Road, Camperdown NSW 2050',
    source: 'https://sydneymusic.net/gig-guide/venues/the-lady-hampshire'
  }
};

export const venueRegister = candidates.map(([id,name])=>({
  id:'registered:'+id, name, city:'Sydney', status:'unverified', areas:[], aliases:[],
  ...verified[id], checkedOn:verified[id]?'2026-12-14':''
}));
