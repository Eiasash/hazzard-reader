/* Shared matching for every reader search field. One place knows what the reader typed and the other ways the same thing
   is named or spelt: a listed clinical name or abbreviation, a medicine's brand, a word one letter off, a name printed with
   digits or hyphens between its letters, a listed Hebrew name typed or printed with a letter attached in front. Each screen
   brings its own texts. A chapter request is resolved against the actual chapter ID by each screen, independently of numbers
   in its prose. */
window.HazzardSearchTerms = (() => {
  // Fold spelling only for lookups. Keep the original glyphs and offsets for
  // marks and links, including accents typed as a separate combining character.
  const accents=/[\u00c0-\u024f\u0300-\u036f\u0591-\u05c7\u1e00-\u1eff]/;
  const fold=value=>(accents.test(value)?value.normalize('NFD').replace(/\p{M}/gu,''):value).toLowerCase();
  function originalRange(text,lower,at,length){
    if(text.length===lower.length)return {at,length};
    let from=0,end=0,pos=0;
    for(const ch of text){
      const n=fold(ch).length;
      if(n&&pos>=at+length)break;
      if(n&&pos===at)from=end;
      end+=ch.length;pos+=n;
    }
    return {at:from,length:end-from};
  }
  function normalize(value) {
    return String(value ?? '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  }
  function prepare(value) {
    const text=normalize(value);
    return {text,words:text?text.split(' '):[]};
  }
  function oneEdit(a,b) {
    if(Math.abs(a.length-b.length)>1)return false;
    let i=0;
    while(i<a.length&&i<b.length&&a[i]===b[i])i++;
    if(a.length===b.length){
      if(a.slice(i+1)===b.slice(i+1))return true;
      return i+1<a.length&&a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
    }
    return a.length>b.length?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1);
  }
  // A typed word of five letters or more stands for a printed word one letter away: a letter missing, doubled, swapped or wrong.
  const slip=(word,printed)=>word.length>=5&&!/\d/u.test(word)&&oneEdit(word,printed);
  // Among all the printed words, the first letter must be the same (tscore is T-score, not score), a British oe or ae aside.
  const start=word=>/^[oa]e/.test(word)?word[1]:word[0];
  const close=(word,printed)=>start(word)===start(printed)&&slip(word,printed);
  // Inside a name of several words the other words hold the meaning, so a letter missing at either end counts as well.
  const off=(word,listed)=>word!==listed&&Math.max(word.length,listed.length)>=(HEBREW.test(word)?3:5)&&start(word)===start(listed)&&oneEdit(word,listed);
  const WORD=/[\p{L}\p{N}\p{M}_]/u,HEBREW=/[\u05d0-\u05ea]/;
  // Letters Hebrew attaches in front of a word: one of them, or two in the order the language allows (and, that, from the,
  // when). Small words come and go inside a name.
  const ATTACHED='והבכלמש',PAIRS=['וה','וב','וכ','ול','ומ','וש','שה','שב','שכ','של','שמ','מה','כש'];
  const SMALL=new Set(['של','על','את','עם','אל','או']);
  // A printed word that only looks like a listed name with a letter in front: השפעת is mostly "the effect of".
  const OTHER=new Set(['השפעת']);

  // Names a reader types: Hebrew names and spellings, abbreviations. One row per chapter term, names split by |;
  // the term is what the same subject is called in the text. A term ending in * is the beginning of the printed words.
  const listed=new Map([
    ['שבריריות|שברירי|שבירות','42','frailty'],['נפילות|נפילה','43','falls'],['tug','43','timed up and go'],['הפרעות שינה|הפרעת שינה|נדודי שינה|אינסומניה','44','insomnia'],
    ['שינה','44','sleep'],['דום נשימה בשינה|osa','44','sleep apnea'],['סינקופה|עילפון|התעלפות','45','syncope'],['סחרחורת|סחרחורות','45','dizziness'],
    ['פצעי לחץ|פצע לחץ|כיבי לחץ|כיב לחץ|bedsore|bedsores','46','pressure injur*'],
    ['אי נקיטת שתן|אי שליטה|אי שליטה על שתן|אי שליטה במתן שתן|דליפת שתן|בריחת שתן','47','urinary incontinence'],
    ['התעללות|התעללות בקשישים|התעללות בזקנים|elder abuse','48','elder mistreatment'],['סרקופניה','49','sarcopenia'],['ניידות|הליכה','50','mobility'],
    ['אוסטאופורוזיס|אוסטיאופורוזיס|בריחת סידן','51','osteoporosis'],['אוסטאוארטריטיס|אוסטיאוארטריטיס|שחיקת סחוס|שחיקת מפרקים|oa','52','osteoarthritis'],
    ['שבר ירך|שבר בירך|שברי ירך|שבר צוואר הירך|שבר בצוואר הירך','53','hip fracture'],['פעילות גופנית|התעמלות','54','exercise'],['שיקום','55','rehabilitation'],
    ['fim','55','functional independence measure'],['mci|ירידה קוגניטיבית|ירידה קוגניטיבית קלה','57','mild cognitive impairment'],
    ['delirium|דליריום|בלבול|בלבול חריף|מצב בלבולי חריף','58','delirium'],['cam','58','confusion assessment method'],['דמנציה|שיטיון|קיהיון','59','dementia'],
    ['אלצהיימר|מחלת אלצהיימר','59','alzheimer'],['dlb','59','dementia with lewy bodies'],['normal pressure hydrocephalus','59'],
    ['bpsd|הפרעות התנהגות|תסמינים התנהגותיים','60','behavioral and psychological symptoms of dementia'],['parkinson|parkinsons|פרקינסון|מחלת פרקינסון','61','parkinson'],
    ['שבץ|שבץ מוחי|אירוע מוחי|cva','62','stroke'],['tia','62','transient ischemic attack'],['tbi|חבלת ראש','64','traumatic brain injury'],['דיכאון|דכאון|mdd','65','depression'],
    ['חרדה|חרדות','66','anxiety'],['אובדנות','66','suicide'],['טיפול פליאטיבי|פליאטיבי|סוף החיים','67','palliative'],['הוספיס','70','hospice'],
    ['כאב|כאבים|טיפול בכאב|שיכוך כאב','68','pain'],['אתיקה','72','ethics'],['מחלת לב כלילית|מחלה כלילית|cad|ihd','74','coronary'],
    ['מסתמים|מחלות מסתמים|מחלת מסתמים','75','valvular'],['היצרות אאורטלית|היצרות מסתם אאורטלי|tavi|tavr','75','aortic stenosis'],
    ['אי ספיקת לב|chf|hfpef|hfref','76','heart failure'],['פרפור פרוזדורים|פרפור עליות|פרפור פרוזדורי|af|afib|a fib','77','atrial fibrillation'],
    ['הפרעות קצב|הפרעת קצב','77','arrhythmia'],['מחלת כלי דם היקפית|pad|pvd','78','peripheral arter*'],['יתר לחץ דם|לחץ דם גבוה|htn','79','hypertension'],
    ['copd|קופד|מחלת ריאות חסימתית','81','chronic obstructive pulmonary disease'],['אי ספיקת כליות|אי ספיקת כליה|מחלת כליות','83','kidney disease'],
    ['aki','83','acute kidney injury'],['ckd','83','chronic kidney disease'],['דיברטיקוליטיס','84','diverticulitis'],['gerd|צרבת|רפלוקס','85','gastroesophageal reflux'],
    ['כיב פפטי|כיב קיבה','85','peptic ulcer'],['עצירות','87','constipation'],['סרטן','88','cancer'],['סרטן שד|סרטן השד','89','breast cancer'],
    ['סרטן ערמונית|סרטן הערמונית','90','prostate cancer'],['סרטן ריאה|סרטן הריאה|סרטן ריאות','91','lung cancer'],['סרטן מעי|סרטן המעי הגס|סרטן מעי גס','92','colorectal'],
    ['סרטן עור|סרטן העור','93','skin cancer'],['מלנומה','93','melanoma'],['אנמיה','94','anemia'],['מיאלומה|מיאלומה נפוצה','95','myeloma'],
    ['vte|פקקת','96','venous thromboembolism'],['dvt','96','deep vein thrombosis'],['pe|תסחיף ריאתי','96','pulmonary embolism'],['בלוטת התריס|בלוטת המגן|תירואיד','98','thyroid'],
    ['underactive thyroid|תת פעילות בלוטת התריס|תת תריסיות','98','hypothyroidism'],['סוכרת|סכרת|dm|t2dm','99','diabetes'],['pmr|polymyalgia','100','polymyalgia rheumatica'],
    ['gca|temporal arteritis','100','giant cell arteritis'],['דלקת מפרקים שגרונית|ra','101','rheumatoid arthritis'],['כאב גב|כאבי גב','102','back pain'],
    ['היצרות תעלת השדרה','102','spinal stenosis'],['פיברומיאלגיה','103','fibromyalgia'],['זיהומים|זיהום','104','infection'],['אנטיביוטיקה','104','antibiotic'],
    ['דלקת ריאות','105','pneumonia'],['שחפת|tb','105','tuberculosis'],['uti|דלקת בדרכי השתן|זיהום בדרכי השתן|דלקת שתן|זיהום בשתן','106','urinary tract infection'],
    ['shingles|הרפס זוסטר|שלבקת חוגרת','107','herpes zoster'],['שפעת','108','influenza'],['קורונה','108','covid'],['הערכה גריאטרית|cga','8','geriatric assessment'],
    ['כשירות','10','capacity'],['בדיקות סקר','11','screening'],['חיסונים|חיסון','11','vaccin*'],['מיון','15','emergency department'],
    ['בית אבות|בתי אבות|מוסד סיעודי','16','nursing home'],['polypharmacy|ריבוי תרופות|פוליפרמציה','22','polypharmacy'],['אלכוהול|alcohol','23','alcohol'],
    ['לפני ניתוח|טרום ניתוח','27','preoperative'],['הרדמה','28','anesthesia'],['תזונה','30','nutrition'],['תת תזונה','30','malnutrition'],['השמנה','30','obesity'],
    ['peg|פג|גסטרוסטומיה','30','gastrostomy'],['בליעה|הפרעות בליעה|הפרעת בליעה|דיספגיה','31','dysphagia'],['בריאות הפה','32','oral health'],['ראייה|לקות ראייה','33','low vision'],
    ['גלוקומה|גלאוקומה','33','glaucoma'],['קטרקט|cataracts','33','cataract*'],['שמיעה|ירידה בשמיעה|לקות שמיעה|ליקוי שמיעה','34','hearing'],['bph|ערמונית מוגדלת|הגדלת ערמונית','38','benign prostatic'],
    ['היפונתרמיה','39','hyponatremia'],['aredia',null,'pamidronate'],['folate|vitamin b9',null,'folic acid'],['חוק|ישראל|ברוקדייל|אפוטרופוס|אפוטרופסות|ייפוי כוח|ייפוי כוח מתמשך|הנחיות מקדימות','law'],
    ['מאמרים|p005|beers|aa iwg|vascog','articles'],
    ['ניטרוס',null,'nitrous oxide'],
    ['וורפרין|וורפארין|וארפרין|קומדין',null,'warfarin'],
    ['aspirashion',null,'aspiration'],['lewy body|lewi body','59','lewy bod*'],
    ['c diff|cdiff|c difficile|clostridium difficile','104','clostridioides difficile'],
    ['vit d',null,'vitamin d'],['vit b12',null,'vitamin b12'],
    ['oedema',null,'edema'],['tumour',null,'tumor*'],
    ['סטטינים|סטטין',null,'statin*'],['קרישה',null,'coagulation'],
    ['זונדה','30','nasogastric'],['מורפיום',null,'morphine'],
    ['יפוי כח|יפוי כוח|ייפוי כח','law','ייפוי כוח'],
    ['הזיות|הזיה|הלוצינציות|הלוצינציה|הלוסינציות|הלוסינציה',null,'hallucination*'],
    ['הזיות ראייה|הזיות ראיה|הזיות חזותיות|הלוצינציות ראיה|הלוצינציות ראייה',null,'visual hallucination*'],
    ['מחשבות שווא|מחשבת שווא|דלוזיות',null,'delusion*'],
    ['פסיכוזה','60','psychosis'],
    ['אי שקט|אגיטציה','60','agitation'],
    ['תוקפנות|אגרסיביות','60','aggression'],
    ['אפתיה|אפטיה','60','apathy'],
    ['קשב',null,'attention'],
    ['פגיעה בקשב|חוסר קשב','58','inattention'],
    ['רמת הכרה|מצב הכרה',null,'level of consciousness'],
    ['אובדן הכרה|איבוד הכרה','45','loss of consciousness'],
    ['זיכרון|זכרון',null,'memory'],
    ['קוגניטיבי|קוגניטיבית|קוגניטיביים|קוגניטיביות',null,'cognitive'],
    ['מבחן שעון|ציור שעון','8','clock drawing'],
    ['גופיפי לוי|גופיפי לואי','59','lewy bod*'],
    ['דמנציה וסקולרית|שיטיון וסקולרי','59','vascular dementia'],
    ['רעד','61','tremor*'],
    ['נוקשות שרירים|ריגידיות','61','rigidity'],
    ['דיסקינזיה|דיסקינזיות','61','dyskinesia*'],
    ['פרכוסים|פרכוס',null,'seizure*'],
    ['אפזיה|אפאזיה','62','aphasia'],
    ['אפרקסיה|אפרכסיה','55','apraxia'],
    ['מחשבות אובדניות','65','suicidal ideation'],
    ['טיפול|טיפולים',null,'treatment*'],
    ['טיפול תרופתי',null,'drug therapy'],
    ['טיפול מונע|מניעה|מניעת',null,'prevention'],
    ['אבחנה|אבחון',null,'diagnosis'],
    ['אבחנה מבדלת',null,'differential diagnosis'],
    ['בירור|הערכה',null,'evaluation'],
    ['בדיקה גופנית|בדיקה פיזיקלית',null,'physical examination'],
    ['תסמינים|תסמין|סימפטומים|סימפטום',null,'symptom*'],
    ['גורמי סיכון|גורם סיכון',null,'risk factor*'],
    ['סיכון|סיכונים',null,'risk*'],
    ['סיבוך|סיבוכים',null,'complication*'],
    ['תמותה',null,'mortality'],
    ['תוחלת חיים',null,'life expectancy'],
    ['איכות חיים',null,'quality of life'],
    ['אשפוז|אשפוזים',null,'hospitalization*'],
    ['טיפול נמרץ',null,'intensive care'],
    ['מעקב',null,'follow-up'],
    ['מינון|מינונים',null,'dose*'],
    ['תופעת לוואי|תופעות לוואי',null,'adverse effect*'],
    ['התווית נגד|התוויה נגד|התוויות נגד',null,'contraindication*'],
    ['טיפול אנטיביוטי|אנטיביוטי',null,'antibiotic*'],
    ['נוגדי קרישה|נוגד קרישה',null,'anticoagulant*'],
    ['נוגדי טסיות|נוגד טסיות',null,'antiplatelet*'],
    ['סטרואידים|קורטיקוסטרואידים',null,'corticosteroid*'],
    ['בנזודיאזפינים|בנזודיאזפין',null,'benzodiazepine*'],
    ['אופיואידים|אופיאטים',null,'opioid*'],
    ['תרופות אנטיכולינרגיות|אנטיכולינרגי|אנטיכולינרגיות',null,'anticholinergic*'],
    ['אנטיפסיכוטיות|אנטיפסיכוטי|אנטי פסיכוטיות|נוגדי פסיכוזה',null,'antipsychotic*'],
    ['ירידה תפקודית|הידרדרות תפקודית','55','functional decline'],
    ['תפקוד יומיומי|פעולות יומיומיות|פעולות יומיום','8','activities of daily living'],
    ['הליכון|הליכונים','55','walker*'],
    ['מקל הליכה|מקל נקודה|מקל','55','cane*'],
    ['כיסא גלגלים|כסא גלגלים|עגלת נכים','55','wheelchair*'],
    ['הפרעת הליכה|הפרעות הליכה','50','gait'],
    ['שיווי משקל|שווי משקל','50','balance'],
    ['מהירות הליכה|קצב הליכה','50','gait speed'],
    ['חולשה',null,'weakness'],
    ['כוח שריר|כוח שרירים|חוזק שריר','49','muscle strength'],
    ['מסת שריר|מסת שרירים','49','muscle mass'],
    ['הגבלה פיזית|הגבלה פיסית|הגבלה גופנית|ריסון פיזי','law','physical restraint*'],
    ['הסכמה מדעת','law','informed consent'],
    ['סיעוד מורכב|סיעודי מורכב|סיעודית מורכבת','law'],
    ['תשוש נפש|תשושי נפש|תשושת נפש','law'],
    ['ועדת אתיקה','law','ethics committee'],
    ['מיופה כוח|מיופת כוח|מיופה כח','law'],
    ['שבר|שברים',null,'fracture*'],
    ['צוואר הירך|צואר הירך','53','femoral neck'],
    ['החלפת מפרק|ארתרופלסטיקה','53','arthroplasty'],
    ['קיבוע פנימי','53','internal fixation'],
    ['כאב בחזה|כאבים בחזה',null,'chest pain'],
    ['הטרייה|הטריה','46','debridement'],
    ['רקמה נמקית|רקמת נמק','46','necrotic tissue'],
    ['פצע|פצעים','46','wound*'],
    ['שיעול',null,'cough'],
    ['חום|חום גבוה',null,'fever'],
    ['כאב נוירופתי|כאב נוירופטי|כאבים נוירופתיים|כאבים נוירופטיים|כאב עצבי','68','neuropathic pain'],
    ['נוירופתיה|נוירופטיה|נאורופתיה|נאורופטיה|נוירופתיות',null,'neuropathy'],
    ['נוירופתיה היקפית|נוירופתיה פריפרית|נוירופטיה היקפית|נוירופטיה פריפרית',null,'peripheral neuropathy'],
    ['נוירופתיה סוכרתית|נוירופטיה סוכרתית|נוירופתיה סכרתית|נוירופטיה סכרתית','99','diabetic neuropathy'],
    ['לאחר ניתוח|אחרי ניתוח|לאחר הניתוח|אחרי הניתוח|בתר ניתוחי|בתר ניתוחית|פוסט ניתוחי|פוסט ניתוחית','27','postoperative'],
    ['ניתוח|ניתוחים',null,'surg*'],
    ['הפסקת תרופה|הפסקת תרופות|להפסיק תרופה|להפסיק תרופות|להפסיק את התרופה|הפסקת התרופה|הפסקת טיפול תרופתי|להפסיק טיפול תרופתי','22','deprescri*'],
    ['הפסקת טיפול|להפסיק טיפול|להפסיק את הטיפול',null,'discontinu*'],
    ['תרופה|תרופות',null,'medication*'],
    ['הפחתת מינון|הורדת מינון|להפחית מינון|להוריד מינון',null,'dose reduction'],
    ['תוך ורידי|תוך ורידית|תוך ורידיים|תוך ורידיות',null,'intravenous*'],
    ['הפסקה הדרגתית|הפסקת טיפול בהדרגה|הפחתה הדרגתית במינון',null,'taper*'],
    ['מחלת לב איסכמית|מחלת לב איסקמית','74','coronary artery disease'],
    ['אי ספיקה כלייתית|אי ספיקה כילייתית','83','kidney disease'],
    ['אי ספיקה כלייתית כרונית|אי ספיקה כילייתית כרונית','83','chronic kidney disease'],
    ['ירידה בזיכרון|ירידה בזכרון|פגיעה בזיכרון|פגיעה בזכרון',null,'memory loss'],
    ['דמנציה מתקדמת|שיטיון מתקדם','59','advanced dementia'],
    ['אקו לב|אקו של הלב|אקוקרדיוגרפיה',null,'echocardiogra*'],
    ['אקג|אלקטרוקרדיוגרם','H247s','ecg'],
    ['קוצב לב|קוצב|קוצבים','77','pacemaker*'],
    ['אי ספיקת כליות חריפה|אי ספיקה כלייתית חריפה|פגיעה כלייתית חריפה','H321s','acute kidney injury'],
    ['סימנים חיוניים|מדדים חיוניים',null,'vital signs'],
    ['לחץ דם נמוך|תת לחץ דם',null,'hypotension'],
    ['דיאליזה|דיאליזות','83','dialysis'],
    ['המודיאליזה|המו דיאליזה','83','hemodialysis'],
    ['הנשמה|הנשמה מלאכותית|הנשמה מכנית',null,'mechanical ventilation'],
    ['ניקור מותני|ניקור מתני',null,'lumbar puncture'],
    ['תרבית שתן|תרביות שתן|תרבית של שתן','106','urine culture*'],
    ['תרבית דם|תרביות דם',null,'blood culture*'],
    ['קתטר שתן|קטטר שתן|צנתר שתן|צנתר לשתן','106','urinary catheter*'],
    ['קתטר|קטטר|צנתר|צנתרים',null,'catheter*'],
    ['אלח דם|ספסיס|ספסיז','H315s','sepsis'],
    ['צילום חזה|צילום בית חזה|צילום בית החזה',null,'chest radiograph*'],
    ['גזים בדם|גזים בדם עורקי',null,'blood gas*'],
    ['ספירת דם|ספירת דם מלאה',null,'blood count*'],
    ['לויקוציטים|ליקוציטים|לאוקוציטים',null,'leukocyte*'],
    ['טסיות|טסיות דם|טרומבוציטים',null,'platelet*'],
    ['אלבומין',null,'albumin'],
    ['סידן',null,'calcium'],
    ['היפרקלצמיה|היפרקלצימיה','H57s','hypercalcemia'],
    ['ויטמין ד|ויטמין d','51','vitamin d'],
    ['ויטמין b12|ויטמין b 12|ויטמין בי 12',null,'vitamin b12'],
    ['ברזל',null,'iron'],
    ['גלוקוז|סוכר בדם|רמת הסוכר בדם',null,'glucose'],
    ['עישון|עישון סיגריות',null,'smoking'],
    ['ירידה בתפקוד|הידרדרות בתפקוד|התדרדרות תפקודית','55','functional decline'],
    ['מרותק למיטה|מרותקת למיטה|רתוק למיטה|רתוקה למיטה',null,'bedbound'],
    ['רחצה|רחיצה',null,'bathing'],
    ['היפוקלצמיה|היפוקלצימיה','H57s','hypocalcemia'],
    ['דריכה|נשיאת משקל','53','weight bearing'],
    ['צפיפות עצם|צפיפות העצם','51','bone mineral density'],
    ['החלפת מפרק ירך|החלפת מפרק הירך','53','hip arthroplasty'],
    ['כאבי שרירים|כאב שרירים|מיאלגיה','100','myalgia*'],
    ['היפרגליקמיה','99','hyperglycemia'],
    ['ממאירות|ממאירויות',null,'malignanc*'],
    ['גרורות|גרורה',null,'metastas*'],
    ['גרורתי|גרורתית',null,'metastatic'],
    ['חום ממושך|חום מתמשך',null,'persistent fever'],
    ['היפרקלמיה|היפרקלימיה','H56s','hyperkalemia'],
    ['היפוקלמיה|היפוקלימיה','H56s','hypokalemia'],
    ['חום גוף|טמפרטורת גוף',null,'body temperature'],
    ['קוצר נשימה|דיספניאה|דיספנאה',null,'dyspnea'],
    ['סטורציה|ריווי חמצן|רוויית חמצן',null,'oxygen saturation'],
    ['חמצן',null,'oxygen'],
    ['אספירציה|שאיפה לריאות','31','aspiration'],
    ['בצקת|בצקות',null,'edema'],
    ['נוזלים',null,'fluid*'],
    ['התייבשות|דהידרציה',null,'dehydration'],
    ['ירידת משקל|ירידה במשקל|איבוד משקל|אובדן משקל','30','weight loss'],
    ['תיאבון|תאבון','30','appetite'],
    ['הזנה',null,'feeding'],
    ['הזנה בצינור|הזנת צינור','30','tube feeding'],
    ['שלשול|שלשולים',null,'diarrhea'],
    ['הקאה|הקאות',null,'vomiting'],
    ['בחילה|בחילות',null,'nausea'],
    ['דימום|דימומים',null,'bleeding'],
    ['דימום מדרכי העיכול|דימום ממערכת העיכול',null,'gastrointestinal bleeding'],
    ['פינוי קריאטינין|פינוי קראטינין',null,'creatinine clearance'],
    ['קריאטינין|קראטינין',null,'creatinine'],
    ['תפקודי כליה|תפקוד כלייתי|תפקוד כליות',null,'renal function'],
    ['אי ספיקת כליות כרונית|מחלת כליות כרונית','83','chronic kidney disease'],
    ['אורתוסטטי|אורטוסטטי|אורתוסטטית|אורטוסטטית|אורתוסטטיזם','45','orthostatic'],
    ['תת לחץ דם אורתוסטטי|תת לחץ דם אורטוסטטי|ירידת לחץ דם בעמידה|ירידה בלחץ הדם בעמידה','45','orthostatic hypotension'],
    ['לחץ דם|לחצי דם',null,'blood pressure'],
    ['קצב לב|קצב הלב',null,'heart rate'],
    ['ברדיקרדיה','77','bradycardia'],
    ['אוטם שריר הלב|אוטם בשריר הלב|התקף לב','74','myocardial infarction'],
    ['מקטע פליטה|מקטע הפליטה',null,'ejection fraction'],
    ['היפוגליקמיה','99','hypoglycemia'],
    ['אינסולין','99','insulin'],
    ['שלפוחית השתן|שלפוחית','47','bladder'],
    ['אצירת שתן|עצירת שתן','47','urinary retention'],
    ['צריבה במתן שתן','106','dysuria'],
    ['דחיפות במתן שתן','47','urgency'],
    ['המוגלובין',null,'hemoglobin'],
    ['אירוע מוחי חולף|אירוע איסכמי חולף','62','transient ischemic attack'],
    ['פקקת ורידים עמוקה|פקקת ורידים עמוקים|פקקת ורידית עמוקה','96','deep vein thrombosis'],
    ['הגבלה|ריסון',null,'restraint*'],
    ['דופק',null,'heart rate'],
    ['טיפול מקל','law','palliative care'],
    ['הגבלת נוזלים|הגבלה בנוזלים|הגבלה נוזלים',null,'fluid restriction'],
    ['תפקודי כבד|תפקוד הכבד',null,'liver function'],
    ['wbc',null,'white blood cell*'],
    ['bp',null,'blood pressure'],
    ['hr','77','heart rate'],
    ['hf','76','heart failure'],
    ['סרוקוול|סרוקוואל|קווטיאפין|קוואטיאפין',null,'quetiapine'],
    ['הלופרידול|הלופירידול',null,'haloperidol'],
    ['לוראזפם|לורזפאם|לוראזפאם|לורזפם',null,'lorazepam'],
    ['קלוזפין|קלוזאפין',null,'clozapine'],
    ['קלונזפם|קלונאזפאם|קלונזפאם|קלונאזפם',null,'clonazepam'],
    ['אולנזפין|אולנזאפין',null,'olanzapine'],
    ['ריספרידון',null,'risperidone'],
    ['ציפרמיל|ציפראמיל',null,'citalopram'],['סימבלטה|סימבלטא',null,'duloxetine'],
    ['לסיקס|לאסיקס|פוסיד|פורוסמיד',null,'furosemide'],['ארקוקסיה',null,'etoricoxib'],
    ['גלוקופאז|גלוקופז|גלוקופאג',null,'metformin'],['גנוביה|גאנוביה',null,'sitagliptin'],
    ['נוזינן|נוזינאן|nozinan','72','levomepromazine'],
    ['וזיקר|וסיקר',null,'solifenacin'],['דיגוקסין',null,'digoxin'],
    ['מורפין|מורפיום',null,'morphine'],['מנת',null,'dose*'],
    ['מי מחליט','law','מי מחליט'],['osteoporosis','51','osteoporosis'],
    ['hyponatremia','39','hyponatremia'],['seizure',null,'seizure*']
  ].flatMap(([names,chapter,term])=>names.split('|').map(name=>[name,{chapter,term}])));
  // Hyphens and quotation marks vary in Hebrew typing: אי-ספיקת לב, מלר"ד.
  const nameKey=text=>text.toLowerCase().replace(/[-\u05be\u2013]/g,' ').replace(/["'\u05f3\u05f4]/g,'').replace(/\s+/g,' ').trim();
  // A Hebrew name without its small words, for a reader who types it with others or with none, and without the ה of its
  // later words (צוואר הירך typed צוואר ירך). several: a name of two words or more, which other words are not mistaken for.
  // longNames: every listed name of several words, word by word.
  const core=new Map(),longNames=[];
  for(const [name,entry] of listed){
    const words=name.split(' ');
    if(!HEBREW.test(name)){
      if(words.length>1)longNames.push([words,{...entry,name}]);
      continue;
    }
    const kept=words.filter(word=>!SMALL.has(word)),loose={...entry,name,loose:true,several:kept.length>1};
    const plain=kept.map((word,i)=>i&&word.length>3&&word[0]==='ה'?word.slice(1):word);
    for(const key of new Set([kept.join(' '),plain.join(' ')])){
      if(!core.has(key))core.set(key,loose);
      if(kept.length>1)longNames.push([key.split(' '),loose]);
    }
  }
  // A word as typed, then without its attached letter or two.
  function bare(word){
    const forms=[word];
    if(word.length>2&&ATTACHED.includes(word[0]))forms.push(word.slice(1));
    if(word.length>3&&PAIRS.includes(word.slice(0,2)))forms.push(word.slice(2));
    return forms;
  }
  // The listed name that typed words stand for: letter for letter, or loosely, in Hebrew, with attached letters and other
  // small words. A name of several words read loosely is the name. A single word read without its letter in front, or among
  // small words, is a likely reading (guess): its places follow the places of the typed words.
  function named(text){
    const key=nameKey(String(text ?? '')),exact=listed.get(key);
    if(exact||!HEBREW.test(key))return exact;
    const words=key.split(' ').filter(word=>!SMALL.has(word));
    if(!words.length||words.length>5)return undefined;
    let keys=[''];
    for(const word of words)keys=keys.flatMap(head=>bare(word).map(form=>head?head+' '+form:form));
    for(const candidate of keys){
      const entry=core.get(candidate);
      if(entry)return entry.several?entry:{...entry,guess:'name'};
    }
  }
  // The listed name of several words that typed words are one letter away from: every word as listed but one.
  function almost(text){
    const words=nameKey(String(text ?? '')).split(' ').filter(word=>!SMALL.has(word));
    if(words.length<2||words.length>5)return undefined;
    const forms=words.map(word=>HEBREW.test(word)?bare(word):[word]);
    for(const [parts,entry] of longNames){
      if(parts.length!==words.length)continue;
      let slips=0;
      for(let i=0;i<parts.length&&slips<2;i++){
        if(!forms[i].includes(parts[i]))slips+=forms[i].some(form=>off(form,parts[i]))?1:2;
      }
      if(slips===1)return entry;
    }
  }

  // The medicines' lookup, read once for the Medicines screen and for every search field.
  let lookup,lookupFailed=false,shown=[],names=[],printedAs=[],mixed=[],firsts=[],byFirst=new Map(),brands=new Map(),strict=new Map(),own=new Set();
  // A brand counts alone, before a strength, before the form it comes in or before its maker, so blood or sodium names no medicine.
  const FORMS=new Set(('tablets caplets capsules injection syrup suspension solution drops cream gel emulgel ointment suppositories spray patch '+
    'dragees dispersible chewable modutab velotab flashtab vr diskus inhaler turbuhaler respimat ellipta maintena depot once '+
    'xr cr sr er la xl odt retard forte new teva taro sandoz inovamed avenir medo trima dexcel aguettant renaudin sintetica kalceks '+
    'טבליות קפליות כמוסות קפסולות זריקות זריקה סירופ תרחיף תמיסה טיפות קרם משחה פתילות ספריי מדבקה פורטה חדש טבע תרו אבניר סינטטיקה טורבוהלר אינוומד תרחיץ נוטראל קאר').split(' '));
  // Product names that are ordinary words in the texts (a duplex scan, a point of care, via a tube, the POMA gait test) name
  // no medicine by themselves.
  const ORDINARY=new Set(['point','duplex','foster','tonight','vector','sector','gastro','violet','stud','prenatal','via','poma','דופלקס']);
  function medicines(){
    if(lookup)return lookup;
    const path='data/drug-lookup.json';
    const early=window.HazzardEarlyFetch?.get(path);window.HazzardEarlyFetch?.delete(path);
    return lookup=(early||fetch(path)).then(response => {
      if (!response.ok) throw Object.assign(Error(HazzardHealth.trouble.medicines),{network:true});
      return response.json().catch(error => { throw Error(HazzardHealth.trouble.medicines, {cause:error}); });
    }).then(columns=>{
      const fields=Object.entries(columns);
      if(!columns.id?.length||fields.some(([,values])=>values.length!==columns.id.length))throw Error(HazzardHealth.trouble.medicines);
      const rows=columns.id.map((_,i)=>{
        const row={};
        for(const [key,values] of fields)if(values[i]!=null)row[key]=values[i];
        // The local name leads in the directory. Keep the source spelling
        // and stable IDs for evidence, classes and previously saved links.
        row.displayName=row.name.replace(/\bacetaminophen\b/gi,(_,at)=>at?'paracetamol':'Paracetamol');
        return row;
      });
      shown=rows.filter(entry=>entry.kind==='drug'&&(entry.passages>0||entry.questions>0||entry.studyLines>0));
      names=shown.map(entry=>normalize(entry.name));
      own=new Set(names);
      // The names the texts print for a medicine: its own and its other generic names (paracetamol), each also with a dash,
      // a slash or a space where it has a hyphen. A combination's ingredients one by one.
      const marked=name=>/[-\u2013\/]/.test(name)?[...new Set([name,...['-','\u2013','/',' '].map(mark=>name.replace(/\s*[-\u2013\/]\s*/g,mark))])]:[name];
      const generic=alias=>alias===alias.toLowerCase()&&!/[\d+\/\u05d0-\u05ea]/.test(alias);
      printedAs=shown.map(entry=>[entry.name,...(entry.aliases||[]).filter(generic)].flatMap(name=>marked(name.toLowerCase().trim())));
      mixed=shown.map(entry=>/[+\/]/.test(entry.name)?entry.name.toLowerCase().split(/\s*[+\/]\s*/).filter(Boolean):null);
      brands=new Map();strict=new Map();byFirst=new Map();
      const count=(map,key,i)=>{
        let packs=map.get(key);
        if(!packs)map.set(key,packs=new Map());
        packs.set(i,(packs.get(i)||0)+1);
      };
      firsts=shown.map((entry,i)=>{
        const first=new Set([names[i].split(' ')[0]]);
        for(const alias of entry.aliases||[]){
          // Initials with full stops are one word (X.R. is XR).
          const words=normalize(alias.replace(/\b([A-Za-z])\.(?=[A-Za-z]\b)/g,'$1')).split(' ');
          first.add(words[0]);
          for(let k=1;k<=words.length;k++){
            const whole=k===words.length,strength=!whole&&/^\d/.test(words[k]);
            const drops=words[k]==='eye'&&words[k+1]==='drops';
            if(!whole&&!strength&&!drops&&!FORMS.has(words[k]))continue;
            const key=words.slice(0,k).join(' ');
            // Cut before a form or a maker, a name needs four letters (via, enz). strict: alone or before a strength only.
            if(!whole&&!strength&&key.length<4)continue;
            count(brands,key,i);
            if(whole||strength)count(strict,key,i);
          }
        }
        for(const word of first){
          if(!byFirst.has(word))byFirst.set(word,[]);
          byFirst.get(word).push(i);
        }
        return first;
      });
      lookupFailed=false;
      return rows;
    }).catch(error => { lookup = null; lookupFailed=true; throw error; });
  }
  // A failed lookup leaves the typed places usable. The count tells the reader what is missing.
  // The same physical keys on a standard Israeli keyboard. Try them only
  // after the complete search in this field's current scope returned nothing.
  const latin="qwertyuiopasdfghjkl;'zxcvbnm,./";
  const israeli="/'קראטוןםפשדגכעיחלךף,זסבהנמצתץ.";
  function otherLayout(value){
    const text=value.trim(),english=/[a-z]/i.test(text);
    if(english===HEBREW.test(text))return '';
    const from=english?latin:israeli,to=english?israeli:latin;
    const result=Array.from(text.toLowerCase(),char=>{
      const i=from.indexOf(char);
      return i<0?char:to[i];
    }).join('');
    return /[a-zא-ת]/i.test(result)?result:'';
  }
  // Keep direction changes within the matched phrase, away from the count.
  const isolate=text=>'\u2068'+text+'\u2069';
  const countFor=(line,word)=>word?line+' for '+isolate(word):line;
  // Discard question wording only after neither complete query matched.
  // A listed multiword phrase is a single unit, including its prepositions.
  const general=new Set((
    'מתי מדוע למה איך כיצד מה מהו מהי מהם מהן איזה איזו אילו כמה למי מי האם איפה היכן באיזה באילו באיזו '+
    'של על עם לפני אחרי לאחר בזמן בעת את אצל עבור לגבי לפי בין או גם זה זו יש אין צריך צריכים אפשר כדאי מומלץ '+
    'להתחיל לתת להפסיק לעשות לבצע לבדוק להפנות לטפל לקחת להמשיך למנוע לשקול להחליף לבחור להשתמש '+
    'קריטריונים הקריטריונים תנאים הנחיות המלצות '+
    'what why how when where who whom which should can may to for in on of after before at the a an with and or is are do does '+
    'start stop give use take check criteria recommendations guidelines').split(' '));
  function keyPhrases(phrases){
    const useful=phrases.filter(word=>!general.has(word));
    return [...new Set((useful.length?useful:phrases).map(word=>named(word)?.name||word))];
  }
  function resultLine(line,problems=[]){
    const extra=lookupFailed?[...problems,HazzardHealth.trouble.medicineNames]:problems;
    return [line,...new Set(extra)].filter(Boolean).join(' ');
  }
  const ready=()=>medicines().then(()=>true,()=>false);
  // The medicine a typed name stands for: its own name, then the brand most of its packs carry (the combination itself
  // before one of its ingredients). An ordinary word names one only alone or before a strength. One wrong letter is allowed
  // only on request.
  async function medicine(text,slipped=false){
    await medicines();
    return medicineMatch(text,slipped);
  }
  function medicineMatch(text,slipped=false){
    const name=text.trim().replace(/^(?:מנת|מינון|dose of)\s+/i,'').replace(/\s+(?:dose|dosage)$/i,'');
    const wanted=normalize(named(name)?.term||name);
    if(wanted.length<3)return null;
    const packs=(ORDINARY.has(wanted)?strict:brands).get(wanted),near=i=>!wanted.includes(' ')&&[...firsts[i]].some(first=>slip(wanted,first));
    let best=null;
    shown.forEach((entry,i)=>{
      const score=names[i]===wanted?1e6:packs?.has(i)?1e3+packs.get(i)+(mixed[i]?.5:0):slipped&&near(i)?1+(mixed[i]?.5:0):0;
      if(score>(best?.score||0))best={score,entry};
    });
    if(!best)return null;
    const label=best.entry.displayName;
    const certain=best.score>=1000;
    // Never display a misspelt word as an alias of the suggested medicine.
    const printed=(best.entry.aliases||[]).find(alias=>normalize(alias)===normalize(name));
    // Registration names often come in capitals. Preserve mixed case and
    // short abbreviations, and use the registered spelling for the brand.
    const alias=printed?.replace(/\b[A-Z]{4,}\b/g,word=>word[0]+word.slice(1).toLowerCase())||name;
    return {id:best.entry.id,label:certain&&normalize(label)!==normalize(name)?label+' ('+alias+')':label,guessed:!certain};
  }

  // A term to find in a text: as whole words; with the rest of its word when it is a beginning; a listed Hebrew name also
  // with letters attached in front; every one of several; or a pattern. plain is the term as a prepared text holds it.
  // guess says a place was not found as typed: by another name, or with another spelling. loose: a name read loosely, tried
  // after the typed words themselves.
  const term=(text,more)=>({text,plain:normalize(text),...more});
  const begins=(text,more)=>text.endsWith('*')?term(text.slice(0,-1),{stem:true,...more}):term(text,more);
  const hebrew=text=>text.length>=3&&HEBREW.test(text[0]);
  // The names the texts print for a medicine, each a term of its own, or a combination's ingredients together.
  const single=i=>mixed[i]?[{all:mixed[i].map(part=>term(part))}]:printedAs[i].map(name=>term(name));
  // The medicine a typed brand stands for, as the texts print it. A brand of several medicines is their combination: the
  // ingredients together. One letter off, the nearest names and brands each give a guess, a brand as the brand itself does.
  function generics(wanted,slipped){
    if(!slipped&&(wanted==='acetaminophen'||wanted==='paracetamol'))
      return [term(wanted==='acetaminophen'?'paracetamol':'acetaminophen',{guess:'name'})];
    if(wanted.length<3||!shown.length||own.has(wanted)||ORDINARY.has(wanted))return [];
    if(slipped){
      if(wanted.includes(' '))return [];
      const found=[];
      for(const [word,rows] of byFirst){
        if(found.length>2)break;
        if(ORDINARY.has(word)||!close(wanted,word))continue;
        const brand=generics(word,false);
        found.push(...(brand.length?brand:rows.slice(0,2).flatMap(i=>single(i).slice(0,1))).slice(0,2));
      }
      return found.slice(0,3).map(needle=>({...needle,guess:'spelling'}));
    }
    const rows=[...(brands.get(wanted)?.keys()||[])];
    if(!rows.length)return [];
    const guess=needle=>({...needle,guess:'name'}),mixes=rows.filter(i=>mixed[i]);
    if(mixes.length)return mixes.flatMap(single).map(guess);
    // A medicine whose name another of the brand's medicines holds (trimethoprim beside trimethoprim-sulfamethoxazole) is in it.
    const kept=rows.filter(i=>!rows.some(j=>names[j]!==names[i]&&(' '+names[j]+' ').includes(' '+names[i]+' ')));
    return kept.length>1?[guess({all:kept.map(i=>term(printedAs[i][0]))})]:single(kept[0]).map(guess);
  }
  // The other names of a run of typed words: a listed name's term (the name itself too when it was read loosely), then the
  // medicine a brand stands for.
  function others(span){
    const entry=named(span),found=[];
    const printed=span.replace(/[כמנפצ](?= |$)/gu,ch=>({'כ':'ך','מ':'ם','נ':'ן','פ':'ף','צ':'ץ'})[ch]);
    if(printed!==span){
      found.push(term(printed,{guess:'spelling'}));
      const exact=named(printed);
      if(exact?.term)found.push(begins(exact.term,{guess:'spelling'}));
    }
    if(entry?.term==='clostridioides difficile')found.push(term('c. difficile'));
    if(entry?.term==='anticoagulant*')found.push(begins('anticoagulation'));
    if(entry?.term==='nasogastric')found.push(term('tube feeding'));
    if(entry?.term==='neuropathy')found.push(term('neuropathies'));
    if(entry?.loose)found.push(term(entry.name,{attached:hebrew(entry.name),loose:true,guess:entry.guess}));
    if(entry?.term)found.push(begins(entry.term,entry.loose?{loose:true,guess:entry.guess}:undefined));
    const medicines=generics(normalize(span),false);
    return {entry,found:[...found,...medicines],branded:medicines.length>0};
  }
  // A name printed with digits, hyphens or other marks between its letters (CHA₂DS₂-VASc, HAS-BLED, T-score), found by its
  // letters in the lower-case text. Typed digits must be printed; without them the marks between the letters may be digits
  // too. The letters of the texts are written out (Latin, Greek, Hebrew): a pattern that asks for any letter there is holds
  // the page for a quarter of a second the first time it meets a text. A place found this way is another spelling of what
  // was typed. The pattern comes with the ways the letters split into printed runs, which say where the name can be printed.
  const DIGITS=['0\u2080\u2070','1\u2081\u00b9','2\u2082\u00b2','3\u2083\u00b3','4\u2084\u2074','5\u2085\u2075','6\u2086\u2076','7\u2087\u2077','8\u2088\u2078','9\u2089\u2079'];
  const LETTER='a-z\\u00aa\\u00b5\\u00ba\\u00df-\\u024f\\u0370-\\u03ff\\u05d0-\\u05ea';
  function joined(word,splits,more){
    const digits=/\d/.test(word),ends=LETTER+(digits?'0-9':''),marks='[^'+ends+'\\s]{0,'+(digits?2:3)+'}';
    const body=[...word].map(char=>/\d/.test(char)?'['+DIGITS[char]+']':char).join(marks);
    return {joined:new RegExp('(?<!['+LETTER+'0-9])'+body+'(?!['+ends+'])'),splits,guess:'spelling',...more};
  }
  // Every way a word is made of two to four printed runs of letters, each of two letters or more (one letter may lead or
  // end: T-score, LDL-C) and at most one of them of two letters, so chance scraps (in + to + x) make no name.
  function made(word,printed){
    const ways=[];
    const walk=(from,pieces,short)=>{
      if(from===word.length){
        if(pieces.length>1)ways.push(pieces);
        return;
      }
      if(pieces.length===4||ways.length>199)return;
      for(let end=from+1;end<=word.length;end++){
        const piece=word.slice(from,end);
        if(piece===word||short&&piece.length===2)continue;
        if((piece.length>1||!from&&word.length-end>2||end===word.length&&from>1)&&printed.has(piece))walk(end,[...pieces,piece],short||piece.length===2);
      }
    };
    walk(0,[],false);
    return ways;
  }
  // An occurrence of a term in a text, as whole words unless partial. A listed Hebrew name also counts with a letter or two
  // attached in front of it; the place then covers the printed word, and a place that prints the name bare comes first.
  function occurrence(lower,text,needle,partial,exactly){
    const find=needle.text;
    if(partial&&find.length<=3&&HEBREW.test(find))return null;
    let first=null,later=null;
    for(let at=lower.indexOf(find);at>=0;at=lower.indexOf(find,at+find.length)){
      let from=at,end=at+find.length;
      if(needle.stem)while(WORD.test(lower[end]||''))end++;
      let whole=!WORD.test(lower[end]||'');
      if(whole&&WORD.test(lower[at-1]||'')){
        whole=false;
        if(needle.attached){
          from=PAIRS.includes(lower.slice(at-2,at))&&!WORD.test(lower[at-3]||'')?at-2:ATTACHED.includes(lower[at-1])&&!WORD.test(lower[at-2]||'')?at-1:at;
          whole=from<at&&!OTHER.has(lower.slice(from,end));
        }
      }
      if(whole===partial)continue;
      const spelling=text.slice(from,end);
      const exact=whole&&!!exactly?.(spelling);
      const hit={at:from,length:spelling.length,term:spelling,partial,exact};
      if(needle.guess)hit.guess=needle.guess;
      if(exact)return hit;
      if(from<at){hit.attached=true;later ||= hit;}
      else first ||= hit;
    }
    return first||later;
  }
  // Whether typed letters are the letters of several words in a row, digits left out: chadsvasc in "cha2ds2 vasc".
  function run(word,words){
    for(let i=0;i<words.length;i++){
      if(words[i][0]!==word[0])continue;
      let rest=word;
      for(let j=i;j<words.length;j++){
        const part=words[j].replace(/\d/g,'');
        if(!part||!rest.startsWith(part))break;
        rest=rest.slice(part.length);
        if(!rest){if(j>i)return true;break;}
      }
    }
    return false;
  }

  function understood(query,fixes){
    const {literal,plain}=query;
    // The typed words in their places: a run of words that is a listed name or a medicine keeps its other names beside it.
    // A listed Hebrew name typed letter for letter, and a medicine's Hebrew name, are also found with a letter attached in front.
    const slots=[];
    let branded=false;
    for(let i=0;i<plain.length;){
      let size=Math.min(5,plain.length-i),known={found:[]};
      for(;size>1;size--){
        known=others(plain.slice(i,i+size).join(' '));
        if(known.found.length||known.entry)break;
      }
      if(size===1)known=others(plain[i]);
      // The clozapine passage calls WBC monitoring a blood count. Outside
      // this context a blood count can refer to other cell lines.
      if(plain[i]==='wbc'&&plain.some(w=>(named(w)?.term||w)==='clozapine'))
        known.found.push(begins('blood count*',{guess:'name'}));
      branded ||= known.branded;
      const typed=plain.slice(i,i+size).join(' '),attached=hebrew(typed)&&(known.entry?!known.entry.loose:known.found.length>0);
      slots.push({typed,listed:!!known.entry,phrase:term(typed,{attached}),own:plain.slice(i,i+size).map(word=>term(word,{attached:attached&&size===1})),
        others:[...known.found,...(fixes?.get(slots.length)||[])],words:normalize(typed).split(' ').filter(Boolean)});
      i+=size;
    }
    // Another name for all the typed words together (several typed words that are one printed name: chads vasc).
    const first=slots[0],all=slots.length===1?first.phrase:term(literal),together=fixes?.get('all')||[];
    // The typed words with another name in a word's place, as one phrase (atrial fibrilation: atrial fibrillation), so the
    // place of the whole phrase is marked as the right spelling marks it.
    let rephrased=[];
    if(slots.length>1&&slots.length<5){
      let heads=[{text:'',changed:false}];
      for(const slot of slots){
        const options=[{text:slot.typed},...slot.others.filter(other=>other.text&&!other.stem&&!other.attached).slice(0,3)];
        heads=heads.flatMap(head=>options.map((option,i)=>({text:head.text?head.text+' '+option.text:option.text,guess:head.guess||option.guess,
          loose:head.loose||option.loose,changed:head.changed||i>0}))).slice(0,16);
      }
      rephrased=heads.filter(head=>head.changed).map(head=>term(head.text,{guess:head.guess,loose:head.loose}));
    }
    // Other names for everything typed. The certain ones (a listed name typed letter for letter) are tried before the typed
    // words one by one, as they always were; the likely ones (a brand's medicine, a name read loosely, another spelling)
    // only after them, so a place that holds the typed words stays a typed place.
    const forAll=first?[...(slots.length===1?first.others:together),...rephrased]:[];
    const sure=forAll.filter(other=>!other.guess&&!other.loose),likely=forAll.filter(other=>other.guess||other.loose);
    // Another name in a prepared text, as whole words. A listed Hebrew name counts with a letter or two attached in front.
    const held=(padded,needle)=>{
      if(!needle.attached)return padded.includes(' '+needle.plain+(needle.stem?'':' '));
      for(let at=padded.indexOf(needle.plain);at>=0;at=padded.indexOf(needle.plain,at+1)){
        if(padded[at+needle.plain.length]!==' ')continue;
        const from=padded[at-1]===' '?at:ATTACHED.includes(padded[at-1])&&padded[at-2]===' '?at-1:PAIRS.includes(padded.slice(at-2,at))&&padded[at-3]===' '?at-2:-1;
        if(from>=0&&!(from<at&&OTHER.has(padded.slice(from,at+needle.plain.length))))return true;
      }
      return false;
    };
    const holds=(padded,needle)=>!needle.joined&&(needle.all?needle.all.every(part=>held(padded,part)):held(padded,needle));
    // 0 the same text, 1 the typed phrase, 2 every typed word, 2.5 another name in a word's place, 3 with a word one letter
    // off or printed with marks between its letters. Alone, the typed words count without their other names.
    function rank(value,alone=false){
      const source=typeof value==='string'?prepare(value):value;
      if(!query.text)return 0;
      if(!source?.text)return Infinity;
      if(source.text===query.text)return 0;
      const includes=word=>HEBREW.test(word)&&word.length<=3?source.words.includes(word):source.text.includes(word);
      if(plain.every(includes)&&source.text.includes(query.text))return 1;
      let fuzzy=false,renamed=false,padded;
      for(const slot of slots){
        const missing=slot.words.filter(word=>!includes(word));
        if(!missing.length)continue;
        if(!alone&&slot.others.some(other=>holds(padded ||= ' '+source.text+' ',other))){renamed=true;continue;}
        if(missing.some(word=>/\d/u.test(word)||!(word.length>=5&&source.words.some(candidate=>oneEdit(word,candidate))||word.length>=4&&run(word,source.words))))return Infinity;
        fuzzy=true;
      }
      return fuzzy?3:renamed?2.5:2;
    }
    // A text can match only when it holds the first typed word or another name in its place.
    const probes=first?[plain[0],...[...first.others,...together].map(other=>other.joined?other.probe:other.all?other.all[0].text:other.text)]:[];
    // Reject ordinary misses before allocating a lower-case copy of an entire paragraph. Probe only literal
    // letters and digits. Dotted capital I expands when lower-cased, so leave it to the full matcher.
    const leads=probes.map(probe=>probe.split(' ',1)[0]);
    const quick=leads.length&&leads.every(word=>/^[a-z0-9\u05d0-\u05ea]{1,80}$/.test(word))
      ?new RegExp(leads.join('|')+'|'+accents.source,'iu'):null;
    const possible=text=>!quick||quick.test(text);
    const fragment=plain.length===1?term(literal):null;
    // Where a text matches, as whole words and in this order: the typed phrase; a certain other name for all of it; every
    // typed word; a likely other name for all of it; every typed word or another name in its place. Parts of words count
    // only on request, when nothing matches whole.
    function match(text,title=false,partial=true){
      if(!text||!first||!possible(text))return null;
      const lower=fold(text);
      if(lower.length!==text.length){
        const hit=match(lower,title,partial);
        if(!hit)return null;
        const {at,length}=originalRange(text,lower,hit.at,hit.length);
        return {...hit,at,length,term:text.slice(at,at+length)};
      }
      if(!probes.some(probe=>lower.includes(probe)))return null;
      const whole=needle=>occurrence(lower,text,needle,false);
      const other=needle=>{
        if(needle.joined){
          const found=needle.joined.exec(lower);
          return found?{at:found.index,length:found[0].length,term:text.slice(found.index,found.index+found[0].length),partial:false,exact:false,guess:needle.guess}:null;
        }
        if(!needle.all)return whole(needle);
        let earliest=null;
        for(const part of needle.all){
          const hit=whole(part);
          if(!hit)return null;
          if(!earliest||hit.at<earliest.at)earliest=hit;
        }
        return needle.guess?{...earliest,guess:needle.guess}:earliest;
      };
      const any=needles=>{
        for(const needle of needles){
          const hit=other(needle);
          if(hit)return hit;
        }
        return null;
      };
      // Every run of typed words in its place: as typed, or (renamed) by another name where the typed words are missing.
      const each=renamed=>{
        let earliest=null,guess;
        for(const slot of slots){
          let got=slots.length>1&&slot.own.length>1?whole(slot.phrase):null;
          if(!got)for(const word of slot.own){
            const place=whole(word);
            if(!place){got=null;break;}
            if(!got||place.at<got.at)got=place;
          }
          if(!got&&renamed)got=any(slot.others);
          if(!got)return null;
          guess ||= got.guess;
          if(!earliest||got.at<earliest.at)earliest=got;
        }
        return guess&&!earliest.guess?{...earliest,guess}:earliest;
      };
      const exactly=spelling=>/^[A-Z][A-Z0-9]{1,}$/.test(spelling)||title&&lower.trim()===literal;
      const hit=occurrence(lower,text,all,false,exactly)||any(sure)||plain.length>1&&each(false)||any(likely)||slots.length>1&&each(true);
      if(hit)return hit;
      if(!partial)return null;
      if(fragment)return occurrence(lower,text,fragment,true);
      const hits=slots.flatMap(slot=>slot.own).map(word=>whole(word)||occurrence(lower,text,word,true));
      return hits.every(Boolean)?hits.find(found=>found.partial)||null:null;
    }
    // Printed words to look the parts of an index up by: the longest run of the typed words, and of each other name in its
    // place. also: the forms a listed Hebrew name takes with letters attached in front of its first word.
    const longest=text=>(text.match(/[0-9a-z_\u05d0-\u05ea]+/g)||[]).sort((a,b)=>b.length-a.length)[0];
    const looked=(needle,word=longest(needle.text))=>({word,stem:!!needle.stem&&needle.text.endsWith(word||' '),
      also:needle.attached&&word&&needle.text.startsWith(word)?[...ATTACHED,...PAIRS].map(letters=>letters+word):undefined});
    const key=longest(literal),pivot=key&&slots.find(slot=>slot.typed.includes(key));
    const keys=!key?[]:[looked(pivot.phrase,key),...[...pivot.others,...together].map(other=>other.joined?{splits:other.splits}:
      other.all?looked(term(other.all.map(part=>part.text).join(' '))):looked(other))].filter(found=>found.word||found.splits);
    // Typed words that may be misspelt or printed with marks between their letters: alone in their place, with no other name.
    // marked: typed with digits or marks (three characters are enough with a digit: il6).
    const doubts=slots.flatMap((slot,i)=>{
      if(slot.own.length>1||slot.others.length||slot.listed||!slot.words.length)return [];
      const word=slot.words.join('');
      if(slot.words.length===1&&/^\p{L}{4,}$/u.test(word))return [{slot:i,word,spelt:word.length>=5}];
      const runs=slot.words.flatMap(part=>part.match(/\p{L}+/gu)||[]);
      return runs.length&&(word.length>=4||word.length===3&&/\d/.test(word)&&runs.join('').length===2)?[{slot:i,word,marked:true,runs}]:[];
    });
    // With the printed runs of letters of the searched texts, each with the number of parts that hold it. A word typed with
    // digits or marks stands for the same name however its marks are printed. A typed word that at most two parts print
    // also stands for the listed names and the printed words one letter away (and, when nothing prints it, for a medicine
    // one letter away), or else for the name made of the same letters. These places are guesses: they follow the places
    // that match as typed.
    // Where no whole word matches, a one-letter correction precedes partial matches.
    function respelt(printed){
      const guess={guess:'spelling'},extra=new Map();
      let name=null,unfinished=false;
      for(const doubt of printed?doubts:[]){
        const found=[];
        if(doubt.marked){
          // Each typed run of letters as printed, or made of printed runs (sarscov2: sars + cov, pdl1: pd + l).
          let ways=[[]];
          for(const piece of doubt.runs){
            const options=[...(printed.has(piece)?[[piece]]:[]),...made(piece,printed).slice(0,6)];
            ways=ways.flatMap(head=>options.map(tail=>[...head,...tail])).slice(0,60);
          }
          const lead=doubt.runs[0];
          if(ways.length)found.push(joined(doubt.word,ways,{probe:printed.has(lead)&&!made(lead,printed).length?lead:''}));
        }else if((printed.get(doubt.word)||0)<=2){
          const nearby=[],known=printed.has(doubt.word);
          let typing=false;
          for(const candidate of printed.keys()){
            const parts=printed.get(candidate);
            // The beginning of a word that three parts or more print, or letters that nothing prints alone and a printed
            // word holds (cillin in penicillin, preop in preoperative).
            if(candidate.length>doubt.word.length&&(parts>2&&candidate.startsWith(doubt.word)||!known&&candidate.includes(doubt.word)))typing=true;
            if(doubt.spelt&&close(doubt.word,candidate))nearby.push([candidate,parts]);
          }
          if(typing&&(known||!nearby.length)){
            unfinished ||= doubt.slot===slots.length-1;
            continue;
          }
          if(doubt.spelt){
            const forms=HEBREW.test(doubt.word)?bare(doubt.word):[doubt.word];
            for(const [candidate,entry] of listed){
              if(candidate.includes(' ')||!forms.some(form=>close(form,candidate)))continue;
              if(slots.length===1)name ||= {...entry,guess:'spelling'};
              found.push(term(candidate,{attached:hebrew(candidate),...guess}));
              if(entry.term)found.push(begins(entry.term,guess));
            }
            if(!known)found.push(...generics(doubt.word,true));
            for(const [candidate] of nearby.sort((a,b)=>b[1]-a[1]).slice(0,3))if(!found.some(other=>other.text===candidate))found.push(term(candidate,guess));
          }
          if(!found.length){
            const ways=made(doubt.word,printed);
            if(ways.length)found.push(joined(doubt.word,ways,{probe:''}));
          }
        }
        if(found.length)extra.set(doubt.slot,found);
      }
      const whole=[];
      // Several typed words may be one printed name (chads vasc), unless the last of them is still being typed.
      if(printed&&!unfinished&&slots.length>1&&slots.every(slot=>slot.own.length===1&&!slot.others.length&&!slot.listed)){
        const letters=slots.map(slot=>slot.words.join('')).join(''),runs=slots.flatMap(slot=>slot.words.flatMap(part=>part.match(/\p{L}+/gu)||[]));
        if(letters.length>=6&&letters.length<=30&&runs.every(piece=>printed.has(piece)))whole.push(joined(letters,[runs,...made(runs.join(''),printed).slice(0,12)],{probe:''}));
      }
      // The whole search may be a listed name with one of its words a letter off (פרפור פרוזדרים).
      const near=!query.named&&slots.length>1?almost(literal):undefined;
      if(near){
        name ||= {...near,guess:'spelling'};
        whole.push(term(near.name,{attached:hebrew(near.name),...guess}),...(near.term?[begins(near.term,guess)]:[]));
      }
      if(whole.length)extra.set('all',whole);
      return extra.size?{...understood(query,extra),named:query.named||name||undefined}:compiled;
    }
    const compiled={...query,phrases:slots.map(slot=>slot.typed),rank,test:(source,alone)=>Number.isFinite(rank(source,alone)),match,possible,branded,keys,doubts,respelt};
    return compiled;
  }
  const COMPARE=new Set(['vs','vs.','versus','or','&','או','מול','לעומת','לבין']);
  function compile(value) {
    const query=prepare(value);
    const chapter=query.text.match(/^(?:ch(?:apter)?|\u05e4\u05e8\u05e7)\s*(\d{1,3})$/u)?.[1]??null;
    const literal=fold(String(value ?? '').trim().replace(/\s+/g,' '));
    // "Venous vs arterial ulcer" asks for both sides. The word between them need not stand on the page.
    const typed=literal?literal.split(' '):[],sides=typed.filter(word=>!COMPARE.has(word));
    return understood({...query,chapter:chapter?String(Number(chapter)):null,literal,plain:sides.length>1?sides:typed,named:named(literal)},null);
  }
  // The rows a list of questions shows for a typed search, best first: rows found by another name follow the rows that hold
  // the typed words, and rows that match only with a word one letter off are listed only when no row holds the typed words.
  function pick(ranked){
    const typed=ranked.some(row=>row.rank<=2);
    return ranked.filter(row=>!typed||row.rank<3).sort((a,b)=>a.rank-b.rank);
  }
  return {fold,originalRange,normalize,prepare,compile,pick,otherLayout,countFor,isolate,keyPhrases,named,medicines,medicine,medicineMatch,ready,resultLine};
})();
