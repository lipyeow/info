// Print the site's content as A2UI's flat spec (JSON), the form the page receives.
import { loadSiteContent } from '../src/content/site.js';
console.log(JSON.stringify(loadSiteContent(), null, 2));
