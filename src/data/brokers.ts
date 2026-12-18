/**
 * Where to ask for removal. This extension only lists the pages and tracks your
 * progress: it never fills in or submits forms on these sites for you.
 *
 * Links were taken from the "Big Ass Data Broker Opt-Out List" (a copy retrieved
 * 2026-12-13) and Google's help page. Sites move their opt-out pages often, so a
 * link can go stale. If one fails, search the site name plus "opt out" or check the
 * source list for the current page.
 */

export type BrokerKind = 'people-search' | 'marketing' | 'search-engine';

export interface Broker {
  id: string;
  name: string;
  url: string;
  kind: BrokerKind;
  /** Listed as a high-priority site by the source list. */
  priority: boolean;
  notes: string;
}

export const BROKER_SOURCE = {
  name: 'Big Ass Data Broker Opt-Out List',
  url: 'https://github.com/yaelwrites/Big-Ass-Data-Broker-Opt-Out-List',
  retrieved: '2026-12-13'
} as const;

export const BROKERS: Broker[] = [
  {
    id: 'google-results',
    name: 'Google: Results about you',
    url: 'https://support.google.com/websearch/answer/12719076',
    kind: 'search-engine',
    priority: true,
    notes: 'Ask Google to stop showing search results that contain your contact details.'
  },
  {
    id: 'acxiom',
    name: 'Acxiom',
    url: 'https://www.acxiom.com/optout/',
    kind: 'marketing',
    priority: true,
    notes: 'Marketing data broker. Some countries need an email request instead of the form.'
  },
  {
    id: 'beenverified',
    name: 'BeenVerified',
    url: 'https://www.beenverified.com/app/optout/search',
    kind: 'people-search',
    priority: true,
    notes: 'One request per email address, confirmed by a link. Also owns PeopleLooker and PeopleSmart.'
  },
  {
    id: 'checkpeople',
    name: 'CheckPeople',
    url: 'https://checkpeople.com/opt-out',
    kind: 'people-search',
    priority: true,
    notes: 'Asks for your full legal name and birth date.'
  },
  {
    id: 'intelius',
    name: 'Intelius',
    url: 'https://suppression.peopleconnect.us/login',
    kind: 'people-search',
    priority: true,
    notes: 'May need email verification.'
  },
  {
    id: 'mylife',
    name: 'MyLife',
    url: 'https://www.mylife.com/privacyrequest',
    kind: 'people-search',
    priority: true,
    notes: 'May ask for a copy of a driver\u2019s license. Think before sending ID to any broker.'
  },
  {
    id: 'radaris',
    name: 'Radaris',
    url: 'https://radaris.com/control-privacy',
    kind: 'people-search',
    priority: true,
    notes: 'Can take repeated follow-ups before the listing goes away.'
  },
  {
    id: 'smartbackgroundchecks',
    name: 'SmartBackgroundChecks',
    url: 'https://www.smartbackgroundchecks.com/optout',
    kind: 'people-search',
    priority: true,
    notes: 'Likely also clears PeopleFinders.'
  },
  {
    id: 'spokeo',
    name: 'Spokeo',
    url: 'https://www.spokeo.com/optout',
    kind: 'people-search',
    priority: true,
    notes: 'Find your listing, paste its link, confirm by email.'
  },
  {
    id: 'thatsthem',
    name: "That's Them",
    url: 'https://thatsthem.com/optout',
    kind: 'people-search',
    priority: true,
    notes: ''
  },
  {
    id: 'whitepages',
    name: 'Whitepages',
    url: 'https://www.whitepages.com/suppression_requests',
    kind: 'people-search',
    priority: true,
    notes: 'Includes a phone-verification step.'
  },
  {
    id: 'infotracer',
    name: 'InfoTracer',
    url: 'https://infotracer.com/optout/',
    kind: 'people-search',
    priority: false,
    notes: ''
  },
  {
    id: 'peoplesearchnow',
    name: 'PeopleSearchNow',
    url: 'https://www.peoplesearchnow.com/opt-out',
    kind: 'people-search',
    priority: false,
    notes: ''
  },
  {
    id: 'searchpeoplefree',
    name: 'SearchPeopleFree',
    url: 'https://www.searchpeoplefree.com/opt-out',
    kind: 'people-search',
    priority: false,
    notes: 'Search for yourself first, then submit.'
  },
  {
    id: 'socialcatfish',
    name: 'Social Catfish',
    url: 'https://socialcatfish.com/opt-out/',
    kind: 'people-search',
    priority: false,
    notes: 'Confirmed by email. Only ask to remove data you can actually see.'
  },
  {
    id: 'usa-people-search',
    name: 'USA People Search',
    url: 'https://www.usa-people-search.com/removal',
    kind: 'people-search',
    priority: false,
    notes: ''
  },
  {
    id: 'veripages',
    name: 'Veripages',
    url: 'https://veripages.com/inner/control-privacy',
    kind: 'people-search',
    priority: false,
    notes: 'Needs your profile link, an email and a captcha.'
  },
  {
    id: 'zoominfo',
    name: 'ZoomInfo',
    url: 'https://privacyrequest.zoominfo.com/remove/verify',
    kind: 'marketing',
    priority: false,
    notes: 'Mostly business contacts.'
  }
];

export const REQUEST_TEMPLATE = `Subject: Request to remove my personal information

Hello,

Please remove my personal information from your website and from any other sites you operate or supply data to, and confirm by reply once it is done.

Name: [your full name]
Listing link: [the link to the page that shows your information]

Please do not add this email address to any marketing list.

Thank you.`;
