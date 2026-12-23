'use strict';
/* Ironhold i18n (hu/en). */
const I18N = {
  en: {
    title:'Ironhold',
    intro:'Hold the castle gate. The enemy marches up the road.',
    begin:'Start', retry:'Retry',
    start:'Start wave', next:'Next wave', wave:'Wave',
    winTitle:'The keep held!', winText:'You turned back every wave. Well defended, Ironhold.',
    loseTitle:'The gate has fallen', loseText:'The enemy broke through the gate. Try again.',
    hintBuild:'Pick a tower, then tap a grass tile. Tap a built tower to upgrade it.',
    hintNoBuild:'You can\u2019t build there. A grass tile beside the road is needed.',
    hintNoGold:'Not enough Gold.',
    tw_archer:'Archer', tw_catapult:'Catapult', tw_frost:'Frost mage',
    upgrade:'Upgrade', sell:'Sell', max:'Max level', lv:'Lv',
    s_dmg:'Dmg', s_range:'Range', s_splash:'Splash', s_slow:'Slow',
    sound:'Sound', lang:'Language',
    rotate:'Rotate your phone for a bigger board.', close:'Close',
  },
  hu: {
    title:'Ironhold',
    intro:'Tartsd a v\u00e1rkaput. Az ellens\u00e9g az \u00faton k\u00f6zeleg.',
    begin:'Kezd\u00e9s', retry:'\u00dajra',
    start:'Hull\u00e1m ind\u00edt\u00e1sa', next:'K\u00f6vetkez\u0151 hull\u00e1m', wave:'Hull\u00e1m',
    winTitle:'A v\u00e1r kitartott!', winText:'Minden hull\u00e1mot visszavert\u00e9l. J\u00f3l v\u00e9dted Ironholdot.',
    loseTitle:'Elesett a kapu', loseText:'Az ellens\u00e9g \u00e1tt\u00f6rt a kapun. Pr\u00f3b\u00e1ld \u00fajra.',
    hintBuild:'V\u00e1lassz tornyot, majd koppints egy f\u00fcves mez\u0151re. Megl\u00e9v\u0151 toronyra koppintva fejlesztheted.',
    hintNoBuild:'Ide nem \u00e9p\u00edthetsz. F\u00fcves mez\u0151 kell az \u00fat mellett.',
    hintNoGold:'Nincs el\u00e9g Arany.',
    tw_archer:'\u00cdj\u00e1sz', tw_catapult:'Katapult', tw_frost:'Fagym\u00e1gus',
    upgrade:'Fejleszt\u00e9s', sell:'Elad\u00e1s', max:'Max szint', lv:'Lv',
    s_dmg:'Sebz\u00e9s', s_range:'Hat\u00f3t\u00e1v', s_splash:'Robban\u00e1s', s_slow:'Lass\u00edt\u00e1s',
    sound:'Hang', lang:'Nyelv',
    rotate:'Ford\u00edtsd el a telefont a nagyobb p\u00e1ly\u00e1\u00e9rt.', close:'Bez\u00e1r\u00e1s',
  },
};
let LANG = (localStorage.getItem('ih_lang') || (navigator.language||'en').slice(0,2));
if (LANG!=='hu' && LANG!=='en') LANG='en';
function t(k){ return (I18N[LANG] && I18N[LANG][k]) || I18N.en[k] || k; }
function setLang(l){ LANG = (l==='hu')?'hu':'en'; localStorage.setItem('ih_lang',LANG); }
function curLang(){ return LANG; }
