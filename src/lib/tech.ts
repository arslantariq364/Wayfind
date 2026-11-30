// Wayfind lists tech opportunities only. These checks decide, from what the source publishes,
// whether a listing is tech; anything that is not is never saved.
//
// Jobs are judged by their title (the role), not the company or the posting's blurb: a
// "Senior Account Executive" at a software company is a sales job, a "Data Analyst" at a bank
// is a tech job. English, German and French titles are covered (the job boards are European).

/** Roles that are tech by name. */
const TECH_ROLE = new RegExp(
  [
    // software and web
    String.raw`\b(software|web|backend|back-end|frontend|front-end|full[- ]?stack|mobile|ios|android|game|embedded|firmware|platform|application|app|api|integration|automation|test automation|qa|quality assurance|devops|devsecops|mlops|dataops|site reliability|sre|cloud|infrastructure|systems?|network|security|cyber ?security|data|analytics|bi|machine learning|ml|ai|llm|nlp|computer vision|deep learning|robotics|blockchain|smart contract|salesforce|sap|servicenow|mendix|crm|erp|it|tech|technology|engineering|computer science)\b[^,|(]{0,30}\b(engineer|engineering|developer|development|programmer|architect|administrator|admin|analyst|scientist|specialist|consultant|tester|lead|manager|ops|technician|intern|internship|trainee|working student)\b`,
    String.raw`\b(developer|programmer|software engineer|coder|data scientist|data engineer|data analyst|machine learning|ml engineer|ai engineer|ai researcher|research engineer|research scientist|applied scientist|devops|sre\b|site reliability|sysadmin|system administrator|network engineer|security engineer|security analyst|penetration tester|pentester|soc analyst|cloud architect|solutions? architect|software architect|enterprise architect|technical architect|platform engineer|infrastructure engineer|qa engineer|test engineer|tester|scrum master|technical product manager|product owner|ux designer|ui designer|ux\/ui|ui\/ux|product designer|interaction designer|technical writer|database administrator|dba\b|it support|it specialist|it administrator|it consultant|helpdesk|help desk|service desk|technical support engineer|support engineer|hardware engineer|hardware design|electronics engineer|rf engineer|fpga|asic|dft engineer|chip design|vlsi|semiconductor|quantum (software|engineer|computing)|computational|bioinformatic|cto\b|head of (engineering|data|it|technology|security|ai)|engineering manager|vp engineering)`,
    // German / French
    String.raw`\b(softwareentwickler|entwickler|programmierer|informatiker|fachinformatiker|it[- ](administrator|spezialist|berater|consultant|projektleiter|support|systemadministrator|sicherheit)|systemadministrator|anwendungsentwickler|datenanalyst|data[- ]engineer|developpeur|développeur|ingénieur (logiciel|data|devops|cloud|système|systèmes|réseau|sécurité)|testeur|analyste (data|développeur))`,
    // Students and interns in tech fields (flexible ordering, commas, brackets)
    String.raw`\b(intern|internship|werkstudent|working student|praktikum|stage|trainee|graduate|co-op|coop|fellow|fellowship)\b[^,|]{0,40}\b(software|developer|software development|web development|engineering|data|ai|ml|machine learning|it|informatik|cloud|devops|sre|security|cyber ?security|cyber ?defense|infosec|appsec|web|frontend|backend|full[- ]?stack|computer science|tech|technology|mern|mean|stack|systems|network|qa|testing|automation|ui|ux|product design|swe|sde)\b`,
    String.raw`\b(software|developer|software development|web development|engineering|data|ai|ml|machine learning|it|cloud|devops|sre|security|cyber ?security|cyber ?defense|infosec|appsec|web|frontend|backend|full[- ]?stack|computer science|tech|technology|systems|network|qa|testing|automation|ui|ux|product design|swe|sde)\b[^,|]{0,40}\b(intern|internship|werkstudent|working student|praktikum|stage|trainee|graduate|co-op|coop|fellow|fellowship)\b`,
  ].join("|"),
  "i",
);

/** Roles that are not tech even when a tech word appears ("Account Executive, Cloud"). */
const NON_TECH_ROLE =
  /\b(account (executive|manager|development)|sales|business development|(inbound|outbound) .*representative|sdr\b|bdr\b|recruit|talent acquisition|human resources|\bhr\b|people partner|marketing|marketeer|go-to-market|gtm\b|social media|community manager|content (writer|creator|manager)|copywriter|customer success|customer service|account manager|financ(e|ial) (manager|analyst|controller|risk)|accountant|comptable|buchhalter|controller|auditor|legal|lawyer|counsel|paralegal|compliance|office manager|assistant|receptionist|event|logistics|speditions|warehouse|lager|driver|fahrer|mechani[ck]|kfz|nurse|pflege|doctor|physician|teacher|lehrer|chef|koch|cook|barista|cleaner|reinigung|sales engineer|private equity|investment|venture|fundrais|insurance|real estate|immobilien|bauleiter|construction|civil engineer|mechanical engineer|maschinenbau|process engineer|chemical engineer|cryogenic|combustion|hvac|cvc|electrician|elektriker|wohnungsneubau|quality assurance (food|pharma)|supply chain|procurement|einkauf|purchas|operations (manager|lead|supervisor|associate)|graduate scheme|management graduate|leadership program|mba)\b/i;

/** Roles that stay tech even if the exclusion list matches something in the title. */
const ALWAYS_TECH = new RegExp(
  [
    String.raw`\b(sof?tware|developer|data (engineer|scientist|analyst)|machine learning|devops|site reliability|security engineer|cloud engineer|ml engineer|full[- ]?stack|backend|back-end|frontend|front-end|devrel|developer relations|member of technical staff|founding engineer|forward deployed|cryptograph\w*|cyber ?security|cyber ?defense|infosec|appsec|secops|ux designer|ui designer|ux\/ui|ui\/ux|product designer|product design|web designer|ict|swe|sde)\b`,
    String.raw`\bai\b[^,|(]{0,25}\b(engineer|developer|architect|scientist|researcher)`,
    String.raw`\b(python|java|golang|go|rust|c\+\+|ruby|rails|php|typescript|javascript|react|node(\.js)?|\.net|scala|kotlin|swift|flutter|salesforce|sap)\b[^,|(]{0,15}\b(engineer|developer|entwickler|architect)`,
    String.raw`\b(product|saas|analytics|analytical|integration|solutions|platform|workplace|intune|pcb|ecad) engineer`,
    String.raw`\b(technical|tech|ai|data|platform|api) (product|program|project) manager|product manager[^,|(]{0,30}\b(apis?|platform|ai|agentic|inference|data|developer|technical|software|saas|ml)\b|technical (program|project) management`,
    String.raw`\b(director of engineering|vp (of )?engineering|engineering (lead|manager|director)|head of (engineering|cyber ?security|security|data|ai|it|technology|platform))\b`,
    String.raw`\b(software engineering|tech|technology|engineering|computer science|data science|ai|ml|robotics|cyber ?security|cyber ?defense|infosec|appsec|cloud|devops|sre|full[- ]?stack|frontend|front-end|backend|back-end|web|mobile|qa|testing|automation|systems|network|ui|ux|product design|swe|sde) (intern|internship|trainee|apprentice|co-op|coop|fellow|fellowship)\b`,
    String.raw`\b(intern|internship|trainee|apprentice|co-op|coop|fellow|fellowship)\b[^,|]{0,35}\b(software|engineering|developer|software development|web development|tech|technology|computer science|data|ai|ml|machine learning|robotics|cyber ?security|cyber ?defense|infosec|appsec|cloud|devops|sre|full[- ]?stack|frontend|backend|web|mobile|qa|testing|automation|systems|network|ui|ux|product design|swe|sde)\b`,
    // German compounds: Applikationsentwickler, Softwarearchitekt, ICT-Architekt, Fachinformatiker
    String.raw`(entwickler|informatiker|softwarearchitekt|ict-architekt|it-architekt)`,
  ].join("|"),
  "i",
);

/** True when the title names a non-tech role (sales, HR, finance, ...) and no tech role. */
export function isNonTechRole(title: string): boolean {
  return !ALWAYS_TECH.test(title) && NON_TECH_ROLE.test(title);
}

export function isTechRole(title: string): boolean {
  const t = title.replace(/&#\d+;|&amp;/g, "&");
  if (ALWAYS_TECH.test(t)) return true;
  if (NON_TECH_ROLE.test(t)) return false;
  return TECH_ROLE.test(t);
}

/** Topics that make an event, hackathon or course tech. */
const TECH_TOPIC =
  /\b(code|coding|program|programming|software|developer|dev|hack|hackathon|ai|a\.i\.|artificial intelligence|machine learning|ml|data|cloud|web|app|apps|mobile|android|ios|flutter|devops|security|cyber|ctf|blockchain|web3|crypto|iot|robot|robotics|gemini|google|firebase|kubernetes|docker|api|open source|github|linux|python|javascript|typescript|java|c\+\+|rust|go|kotlin|swift|react|algorithm|algorithms|competitive programming|computer science|cs50|tech|technology|engineering|startup|product|ux|ui|design systems?|quantum|ar|vr|xr|game|gaming|llm|agents?|genai|computing|digital|devfest|io extended|build with|study jam|compose camp|solution challenge)\b/i;

/** For hackathons, events and courses: true when the title, themes or tags are about tech. */
export function isTechTopic(...texts: (string | null | undefined)[]): boolean {
  return TECH_TOPIC.test(texts.filter(Boolean).join(" "));
}
