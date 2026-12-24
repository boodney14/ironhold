'use strict';
/* Ironhold level data. 35 levels: 5 regions of 4, then 3 regions of 5 (Cliff Coast, Dark Realm, Scorched Sands). Everything a level needs lives here:
 * - paths: one or more waypoint lists on the 16x9 grid (cell centres are integers, -0.5 / 15.5 / 9.5
 *   are just outside the board). Every path ends at the keep gate on the right edge; a second path
 *   joins the first one somewhere along it. A path is "opened" by the first wave that uses it.
 * - spots: fixed build plots [col,row].
 * - waves: [hpMul, spawnInterval, 'groups']. Groups: letter + count (+ '@pathIndex'), e.g. 'g8 w5@1'.
 *   Letters: g goblin, w wolf, o ogre, b bat (blood bat), h healer (quacksalver), m mercenary,
 *   r battering ram, p plague-bearer (releases rats when it dies), t rat, c cultist, k warlord (boss),
 *   s shieldbearer (a shield that soaks up physical damage), d sand golem (splits into two sandlings), l sandling.
 *   ' | ' splits a wave into lanes that spawn at the same time (e.g. both entrances at once).
 * - hp: level-wide HP multiplier on top of the per-wave one (the main balance knob).
 * - road: road plots [col,row] ON the road; only the Palisade can be built there (blocks ground foes).
 * - boss: warlord strength on this level (HP multiplier; below 1 = the weaker form of the region finales).
 * - siegeGold: extra start-gold multiplier for the siege challenge only (default 1).
 * - hardHp: enemy HP multiplier of the Hard challenge on this level (default HARD_HP, 1.5 in game.js).
 * - oneHp: enemy HP multiplier of the One Life challenge on this level (default 1).
 * - gold, lives, breakT (seconds between waves), flyDirect (bats fly straight from their entrance
 *   to the gate instead of following the road), name/tip in hu+en.
 * The new-enemy info cards appear automatically on the first wave of a level that contains an
 * enemy type the player has not seen yet.
 */
const REGIONS = [
  { id:'meadow', name:{ hu:'Mez\u0151', en:'Meadow' } },
  { id:'forest', name:{ hu:'Erd\u0151', en:'Forest' } },
  { id:'marsh',  name:{ hu:'Mocs\u00e1r', en:'Marsh' } },
  { id:'snow',   name:{ hu:'Havas hegyek', en:'Snowy Mountains' } },
  { id:'ruins',  name:{ hu:'V\u00e1rrom', en:'Castle Ruins' } },
  { id:'coast',  name:{ hu:'Sziklapart', en:'Cliff Coast' } },
  { id:'dark',   name:{ hu:'S\u00f6t\u00e9t birodalom', en:'Dark Realm' } },
  { id:'desert', name:{ hu:'Perzsel\u0151 homok', en:'Scorched Sands' } },
];
const FOE_CODES = { g:'goblin', w:'wolf', o:'ogre', b:'bat', h:'healer', m:'merc', r:'ram', p:'plague', t:'rat', c:'cultist', k:'warlord',
  s:'shield', d:'golem', l:'sandling' };

const LEVEL_DEFS = [
  // ---------------- Meadow ----------------
  { id:1, region:'meadow', bg:'bg', gold:100, hp:0.95,
    name:{ hu:'A malom \u00fatja', en:'The Mill Road' },
    tip:{ hu:'Tipp: a kanyarok mellett \u00e1ll\u00f3 torony k\u00e9tszer is l\u0151het. A korai h\u00edv\u00e1s\u00e9rt b\u00f3nusz Arany j\u00e1r.',
          en:'Tip: towers at the bends hit enemies twice. Call a wave early for bonus Gold.' },
    paths:[[[-0.5,4],[3,4],[3,1],[7,1],[7,7],[11,7],[11,3],[15.5,3]]],
    spots:[[5,2],[9,6],[12,5],[2,2],[9,8],[6,5],[8,3],[2,5],[10,4],[12,2],[4,4],[6,7]],
    waves:[[0.8,1.1,'g6'],[0.9,0.8,'w5 g5'],[1.0,0.9,'g8 w4'],[1.15,0.7,'w8 g8'],[1.3,0.7,'g10 w8 g6']] },
  { id:2, region:'meadow', gold:110, hp:1.15,
    name:{ hu:'Pipacsos d\u0171l\u0151', en:'Poppy Furrows' },
    tip:{ hu:'P\u00e1nc\u00e9los ogre j\u00f6n: a Fagym\u00e1gus var\u00e1zsa \u00e1tmegy a p\u00e1nc\u00e9lon.',
          en:'An armored ogre is coming: the Frost mage\u2019s magic goes through armor.' },
    paths:[[[-0.5,2],[4,2],[4,6],[9,6],[9,2],[12,2],[12,5],[15.5,5]]],
    spots:[[10,4],[3,4],[5,4],[8,4],[2,1],[6,7],[10,1],[10,6],[8,7],[3,6],[4,1]],
    waves:[[0.9,1,'g8'],[1,0.8,'w6 g6'],[1.1,0.9,'g5 o1 g5'],[1.25,0.8,'w8 g6 o2'],[1.4,0.8,'g8 o2 w8'],[1.55,0.7,'o3 g10 w6 o2']] },
  { id:3, region:'meadow', gold:130, hp:1.05,
    name:{ hu:'Juh\u00e1szkereszt', en:'Shepherd\u2019s Cross' },
    tip:{ hu:'S\u0171r\u0171 csapatok j\u00f6nnek: a Katapult k\u00f6ve egyszerre t\u00f6bbet tal\u00e1l el.',
          en:'Tight packs are coming: one Catapult stone hits several of them at once.' },
    paths:[[[-0.5,7],[2,7],[2,1],[6,1],[6,7],[10,7],[10,1],[13,1],[13,4],[15.5,4]]],
    spots:[[12,3],[4,2],[8,6],[1,5],[11,5],[8,8],[1,3],[3,5],[5,5],[7,3],[9,3],[1,1]],
    waves:[[1,0.5,'g12'],[1.1,0.45,'w12'],[1.2,0.6,'g10 o2 g6'],[1.3,0.4,'g16 w8'],[1.45,0.5,'o3 g14'],[1.6,0.4,'w12 g14 o2'],[1.75,0.4,'g20 o4 w10']] },
  { id:4, region:'meadow', gold:130, hp:1.52,
    name:{ hu:'G\u00f3lyaf\u00e9szek-tanya', en:'Stork\u2019s Nest Farm' },
    tip:{ hu:'Rep\u00fcl\u0151 v\u00e9rdenev\u00e9rek: a Katapult nem \u00e9ri el \u0151ket. Az utols\u00f3 hull\u00e1mot egy hadvez\u00e9r vezeti: tartogass r\u00e1 Lovasrohamot.',
          en:'Flying blood bats: the Catapult cannot reach them. A warlord leads the last wave: save a Cavalry Charge for him.' },
    paths:[[[-0.5,1],[5,1],[5,4],[2,4],[2,7],[11,7],[11,3],[15.5,3]]],
    spots:[[3,3],[4,5],[10,5],[12,5],[1,3],[6,5],[1,5],[4,8],[6,2],[9,8],[6,8],[8,6]],
    boss:0.3,
    waves:[[1,0.8,'g10'],[1.1,0.9,'b4 g6'],[1.2,0.6,'w8 b4'],[1.35,0.6,'g10 o2 b5'],[1.5,0.5,'b8 w8'],[1.65,0.55,'g12 o3 b6'],[1.8,0.5,'w10 b8 g10 o3 k1']] },
  // ---------------- Forest ----------------
  { id:5, region:'forest', gold:140, hp:1.81,
    name:{ hu:'Szén\u00e9get\u0151k irt\u00e1sa', en:'Charcoal Burners\u2019 Clearing' },
    tip:{ hu:'A kuruzsl\u00f3 gy\u00f3gy\u00edtja a t\u00e1rsait: \u0151t l\u0151dd le el\u0151sz\u00f6r.',
          en:'The quacksalver heals the others: shoot him down first.' },
    paths:[[[-0.5,4],[2,4],[2,1],[8,1],[8,4],[5,4],[5,7],[13,7],[13,4],[15.5,4]]],
    spots:[[6,3],[7,5],[4,3],[1,2],[11,6],[14,6],[4,5],[9,5],[7,8],[9,2],[11,8],[9,8]],
    waves:[[1,0.8,'g10 w6'],[1.1,0.7,'g6 h1 g6'],[1.2,0.7,'o2 h1 o2 g8'],[1.3,0.55,'b8 w8'],[1.45,0.6,'g8 h1 g8 h1'],[1.6,0.6,'o3 h2 g10'],[1.75,0.5,'w12 b8 g8'],[1.9,0.5,'g10 o4 h2 b8']] },
  { id:6, region:'forest', gold:150, hp:1.67,
    name:{ hu:'Vadkan-szoros', en:'Boar\u2019s Gap' },
    tip:{ hu:'A 3. hull\u00e1mt\u00f3l d\u00e9l fel\u0151l is j\u00f6nnek, \u00e9s p\u00e1nc\u00e9los zsoldosok is. A k\u00e9t \u00fat tal\u00e1lkoz\u00e1s\u00e1n\u00e1l az \u00faton egy C\u00f6l\u00f6ps\u00e1nc-hely van: az feltartja \u0151ket.',
          en:'From wave 3 they also come from the south, armored mercenaries among them. Where the two roads meet there is a Palisade plot on the road: it holds them up.' },
    paths:[[[-0.5,2],[4,2],[4,5],[10,5],[10,3],[15.5,3]],[[2,9.5],[2,7],[7,7],[7,5],[10,5],[10,3],[15.5,3]]],
    spots:[[9,4],[11,4],[8,6],[6,6],[12,2],[6,4],[4,6],[10,2],[10,6],[2,3],[4,8],[2,1],[2,6]],
    road:[[7,5]],
    waves:[[1,0.8,'g10'],[1.1,0.7,'w8 g6'],[1.2,0.9,'m3 | g4@1'],[1.3,0.7,'o2 g6 w6@1'],[1.45,0.6,'b6 m3 g6@1'],[1.6,0.55,'g8 h1 m3 w8@1'],[1.75,0.55,'o3 h1 b6@1 m4'],[1.9,0.5,'w10@1 g12 o2 m4 h2']] },
  { id:7, region:'forest', gold:150, hp:1.3,
    name:{ hu:'A remete forr\u00e1sa', en:'The Hermit\u2019s Spring' },
    tip:{ hu:'A d\u00f6gviv\u0151 hal\u00e1lakor patk\u00e1nyok rajzanak ki a zs\u00e1kj\u00e1b\u00f3l. A Katapult \u00e9s az Olajkatlan egyszerre tal\u00e1lja el \u0151ket.',
          en:'When a plague-bearer dies, rats swarm out of its sack. Catapults and Oil Cauldrons hit them all at once.' },
    paths:[[[-0.5,6],[3,6],[3,2],[8,2],[8,6],[12,6],[12,2],[15.5,2]]],
    spots:[[10,5],[2,4],[4,4],[7,4],[13,4],[10,7],[5,1],[2,7],[7,1],[9,3],[11,3]],
    road:[[8,5],[3,5]],
    waves:[[1,0.8,'g10 w6'],[1.1,0.8,'m2 g8'],[1.2,0.9,'p3'],[1.3,0.8,'o2 h1 p2 h1'],[1.45,0.55,'b8 w8 p2'],[1.6,0.6,'o3 h2 g10 m2'],[1.75,0.5,'w10 b6 p3 h1'],[1.9,0.5,'o3 m3 h2 p3 b8']] },
  { id:8, region:'forest', gold:150, hp:2.35,
    name:{ hu:'\u0150sb\u00fckk\u00f6s', en:'Elderbeech Deep' },
    tip:{ hu:'T\u00edz hossz\u00fa hull\u00e1m: ne k\u00f6ltsd el mindent az elej\u00e9n, fejleszd a legjobb helyen \u00e1ll\u00f3 tornyokat.',
          en:'Ten long waves: do not spend everything early, upgrade the towers on the best plots.' },
    paths:[[[-0.5,1],[3,1],[3,7],[6,7],[6,3],[9,3],[9,7],[12,7],[12,4],[15.5,4]]],
    spots:[[5,5],[7,5],[10,5],[4,3],[2,3],[13,6],[7,7],[2,5],[4,8],[7,2],[10,3],[10,8]],
    road:[[6,4],[9,6]], boss:0.5,
    waves:[[1,0.7,'g14'],[1.05,0.6,'w12 g8'],[1.1,0.7,'g10 m3 g6'],[1.2,0.6,'b8 p3 g6'],[1.3,0.6,'g8 h1 g8 h1 w8'],[1.4,0.55,'o3 m2 g12'],[1.5,0.5,'w14 b8 p3'],[1.6,0.5,'g12 o3 h2 m3'],[1.7,0.45,'b10 w12 o3 p2'],[1.85,0.45,'g16 o4 h2 b8 m3 k1']] },
  // ---------------- Marsh ----------------
  { id:9, region:'marsh', gold:95, hp:1.58, siegeGold:1.4,
    name:{ hu:'N\u00e1dasi r\u00e9v', en:'Reedford Crossing' },
    tip:{ hu:'Sz\u0171k\u00f6s a kassza: kev\u00e9s Arannyal indulsz. H\u00edvd korán a hull\u00e1mokat a b\u00f3nusz\u00e9rt.',
          en:'The purse is thin: you start with little Gold. Call waves early for the bonus.' },
    paths:[[[-0.5,5],[4,5],[4,2],[7,2],[7,6],[11,6],[11,2],[13,2],[13,5],[15.5,5]]],
    spots:[[12,4],[5,4],[9,5],[2,4],[12,6],[9,7],[2,6],[5,1],[5,6],[8,3],[10,3]],
    road:[[7,5]],
    waves:[[1,0.9,'g8'],[1.1,0.7,'w8 g6'],[1.2,0.7,'g8 m2'],[1.3,0.6,'b6 o2 p2'],[1.4,0.6,'o2 h1 g8 h1'],[1.5,0.55,'m3 w10 o1'],[1.6,0.5,'b8 o3 p3 h1'],[1.75,0.5,'o4 h2 m3 w8'],[1.9,0.45,'w12 b8 o4 h1 p3']] },
  { id:10, region:'marsh', gold:160, hp:1.61,
    name:{ hu:'L\u00e1pi g\u00e1t', en:'Bog Dike' },
    tip:{ hu:'Most egyszerre j\u00f6nnek a k\u00e9t bej\u00e1raton, \u00e9s vel\u00fck a kultista, aki var\u00e1zspajzsot von a t\u00e1rsaira. A k\u00f6z\u00f6s szakaszt v\u00e9dd a legjobban.',
          en:'Now they come through both entrances at once, with a cultist who wards his friends against magic. Guard the shared stretch best.' },
    paths:[[[-0.5,2],[5,2],[5,4],[9,4],[9,1],[13,1],[13,4],[15.5,4]],[[-0.5,7],[6,7],[6,4],[9,4],[9,1],[13,1],[13,4],[15.5,4]]],
    spots:[[11,2],[7,3],[7,5],[5,5],[8,1],[9,5],[12,4],[14,1],[4,3],[3,1],[4,8],[2,3],[2,6]],
    road:[[6,4],[9,2]],
    waves:[[1,0.9,'g6 | g6@1'],[1.1,0.8,'w8 | g6@1'],[1.2,0.8,'g4 c2 g4 | w8@1'],[1.3,0.7,'b6 m2 | g8 o1@1'],[1.45,0.7,'g8 h1 c1 | w10@1'],[1.6,0.6,'o3 c2 | b8 p2@1'],[1.75,0.6,'g12 m2 | o2 h1 g8@1'],[1.85,0.55,'w10 b6 c2 | g10 o3@1'],[2,0.5,'o3 h2 c2 m2 | w12 b8 p2@1']] },
  { id:11, region:'marsh', gold:160, hp:1.65, breakT:12,
    name:{ hu:'Lid\u00e9rces ingov\u00e1ny', en:'Wisp Mire' },
    tip:{ hu:'Csak 12 m\u00e1sodperc a sz\u00fcnet a hull\u00e1mok k\u00f6z\u00f6tt. \u00c9p\u00edts el\u0151re.',
          en:'Only 12 seconds between waves. Build ahead.' },
    paths:[[[3,-0.5],[3,3],[8,3],[8,6],[12,6],[12,4],[15.5,4]],[[-0.5,7],[5,7],[5,3],[8,3],[8,6],[12,6],[12,4],[15.5,4]]],
    spots:[[10,5],[7,5],[13,6],[5,2],[10,7],[4,5],[7,2],[8,7],[9,3],[12,3],[6,7],[3,8],[2,2]],
    road:[[8,4],[11,6]],
    waves:[[1,0.8,'g10'],[1.1,0.7,'w8@1 g6'],[1.2,0.7,'o2 g8@1'],[1.3,0.6,'b8 | g6 p2@1'],[1.4,0.6,'g8 h1 c1 w8@1'],[1.5,0.6,'o2 m2 h1 | w8@1'],[1.6,0.55,'b8@1 g12 c2'],[1.7,0.5,'g10 o3 p2 | h1 g10 m2@1'],[1.8,0.5,'w12 b8 c2 | o3 h1@1'],[1.95,0.45,'g14 o3 m3 h2 | w12 b8 p3@1']] },
  { id:12, region:'marsh', gold:170, hp:1.55,
    name:{ hu:'Angoln\u00e1szok faluja', en:'Eelcatchers\u2019 Hamlet' },
    tip:{ hu:'Rohamhull\u00e1mok: sok gyors ellens\u00e9g \u00e9s denev\u00e9rraj. Fagym\u00e1gus a kanyarba, Katapult a s\u0171r\u0171be.',
          en:'Rush waves: many fast foes and bat swarms. Frost mage at a bend, Catapult where they bunch up.' },
    paths:[[[-0.5,3],[2,3],[2,6],[6,6],[6,1],[10,1],[10,6],[13,6],[13,3],[15.5,3]]],
    spots:[[12,4],[4,5],[8,2],[1,5],[14,5],[11,2],[4,7],[5,3],[7,4],[9,4],[11,7],[2,2]],
    road:[[10,3],[6,5]], boss:0.65,
    waves:[[1,0.4,'g16'],[1.1,0.35,'w18'],[1.2,0.4,'b10 g10'],[1.3,0.3,'t24 w8'],[1.4,0.45,'o3 g16 h1 c1'],[1.5,0.35,'b14 w10 p3'],[1.6,0.35,'g20 m3'],[1.7,0.3,'w20 t20 b10'],[1.8,0.35,'g18 o3 h2 c2 w10'],[1.95,0.3,'w16 b14 g16 o3 p4 k1']] },
  // ---------------- Snowy mountains ----------------
  { id:13, region:'snow', gold:170, hp:1.22, flyDirect:true,
    name:{ hu:'Sash\u00e1g\u00f3', en:'Eagle Pass' },
    tip:{ hu:'A hegyek k\u00f6z\u00f6tt a denev\u00e9rek egyenesen a kapuhoz rep\u00fclnek, \u00e9s falt\u00f6r\u0151 kos is j\u00f6n: ha be\u00e9r, 3 \u00e9letet visz el.',
          en:'In the mountains the bats fly straight at the gate, and a battering ram is coming: if it reaches the gate it costs 3 lives.' },
    paths:[[[-0.5,1],[2,1],[2,7],[5,7],[5,2],[8,2],[8,7],[11,7],[11,2],[13,2],[13,5],[15.5,5]]],
    spots:[[12,4],[3,5],[6,4],[9,5],[3,3],[6,6],[9,3],[12,6],[1,3],[1,5],[3,1],[3,8],[6,1]],
    road:[[5,2],[2,6]],
    waves:[[1,0.7,'g12'],[1.1,0.8,'b6'],[1.2,0.6,'w10 g8'],[1.3,0.8,'g6 r1 g4'],[1.4,0.6,'o3 h1 m3'],[1.5,0.5,'b8 o3 w6 r1'],[1.6,0.55,'o4 h1 c2 g6'],[1.7,0.5,'b12 o3 p3 r1'],[1.8,0.45,'w10 o4 h2 m3 b8'],[1.95,0.4,'b14 o4 r2 c2 h2 g8']] },
  { id:14, region:'snow', gold:200, hp:2.16,
    name:{ hu:'Fagyott v\u00edzes\u00e9s', en:'Frozen Falls' },
    tip:{ hu:'Csak nyolc \u00e9p\u00edt\u0151hely van: itt a fejleszt\u00e9s t\u00f6bbet \u00e9r, mint az \u00faj torony.',
          en:'Only eight plots: here an upgrade is worth more than a new tower.' },
    paths:[[[-0.5,6],[3,6],[3,1],[13,1],[13,4],[6,4],[6,7],[15.5,7]]],
    spots:[[8,5],[11,2],[5,3],[8,3],[11,5],[5,5],[2,4],[4,7]],
    road:[[10,4],[6,6]],
    waves:[[1,0.7,'g12'],[1.1,0.6,'w12 g6'],[1.2,0.7,'o3 m2'],[1.3,0.6,'b8 o2 p2'],[1.4,0.6,'g10 h2 c2'],[1.5,0.5,'w14 b6 r1'],[1.6,0.55,'o3 m3 h1 g12'],[1.7,0.5,'b10 o4 p3'],[1.8,0.45,'o5 h2 c2 r1 g8'],[1.95,0.4,'w12 b10 o5 m3 h3 r1']] },
  { id:15, region:'snow', gold:180, hp:1.08, flyDirect:true,
    name:{ hu:'B\u00e1ny\u00e1szok h\u00e1g\u00f3ja', en:'Miners\u2019 Col' },
    tip:{ hu:'K\u00e9t bej\u00e1rat, \u00e9s a denev\u00e9rek mindkett\u0151r\u0151l egyenesen rep\u00fclnek. Az \u00edj\u00e1szok legyenek a kapu el\u0151tt.',
          en:'Two entrances, and the bats fly straight from both. Keep Archers in front of the gate.' },
    paths:[[[-0.5,2],[4,2],[4,6],[8,6],[8,3],[12,3],[12,6],[15.5,6]],[[6,9.5],[6,8],[10,8],[10,3],[12,3],[12,6],[15.5,6]]],
    spots:[[11,5],[9,5],[8,7],[12,7],[10,2],[6,5],[12,2],[3,4],[2,1],[4,7],[8,2],[5,3],[4,1]],
    road:[[11,3],[4,5]],
    waves:[[1,0.8,'g10 | w6@1'],[1.1,0.8,'b6 | o3@1'],[1.2,0.7,'o2 m2 g6 | b6@1'],[1.3,0.6,'o3 w6 | g6 h1 c1@1'],[1.4,0.6,'b8 p2 | o3@1'],[1.5,0.55,'o3 h1 | w10 r1@1'],[1.6,0.5,'o3 b6 c1 | b8 m2@1'],[1.7,0.5,'o4 h1 p2 | w12 o2@1'],[1.8,0.45,'b10 o3 r1 | o4 h1 c1@1'],[1.9,0.45,'o5 h2 m2 | b10 o2 p2@1'],[2.05,0.4,'o5 h2 b8 r1 c2 | w12 o4 b8 m3@1']] },
  { id:16, region:'snow', gold:180, hp:1.38,
    name:{ hu:'H\u00f3f\u00favás-szoros', en:'Driftwind Notch' },
    tip:{ hu:'Az 5. hull\u00e1mn\u00e1l megny\u00edlik a h\u00f3val bet\u00f6lt\u00f6tt d\u00e9li \u00fat. Hagyj p\u00e9nzt a v\u00e9delm\u00e9re.',
          en:'At wave 5 the snowed-in southern road opens. Keep Gold back to defend it.' },
    paths:[[[-0.5,4],[4,4],[4,1],[9,1],[9,5],[13,5],[15.5,5]],[[3,9.5],[3,7],[11,7],[11,5],[13,5],[15.5,5]]],
    spots:[[10,6],[12,6],[11,4],[8,6],[8,3],[2,3],[3,5],[5,2],[5,8],[5,5],[9,8],[7,8],[10,2]],
    road:[[9,4],[6,7]], boss:0.8,
    waves:[[1,0.7,'g12'],[1.1,0.6,'w10 g8'],[1.2,0.7,'o3 h1 m2'],[1.3,0.6,'b8 g10 p2'],[1.4,0.5,'w12@1 g10'],[1.5,0.55,'o3 c1 | g10 h1@1'],[1.6,0.5,'b10 r1 | w10@1'],[1.7,0.5,'g12 o3 m2 | o2 h1 p2@1'],[1.8,0.45,'w12 b8 c2 | g12 r1@1'],[1.9,0.45,'o4 h2 m2 | b10 w10 p2@1'],[2.05,0.4,'g16 o4 h1 c2 k1 | w14 o3 b8 r1@1']] },
  // ---------------- Castle ruins ----------------
  { id:17, region:'ruins', gold:190, hp:1.51,
    name:{ hu:'Leomlott barbak\u00e1n', en:'Fallen Barbican' },
    tip:{ hu:'P\u00e1nc\u00e9los hord\u00e1k: sok ogre j\u00f6n egyszerre. Fagym\u00e1gusok \u00e9s fejlesztett katapultok kellenek.',
          en:'Armored hordes: many ogres at once. You need Frost mages and upgraded Catapults.' },
    paths:[[[-0.5,1],[4,1],[4,4],[1,4],[1,7],[8,7],[8,2],[12,2],[12,6],[15.5,6]]],
    spots:[[2,3],[3,5],[10,3],[6,6],[10,1],[3,8],[5,2],[6,8],[7,4],[9,5],[11,5],[13,3]],
    road:[[4,7],[8,3]],
    waves:[[1,0.7,'g12 m2'],[1.1,0.6,'w10 o3'],[1.2,0.8,'o3 m3'],[1.3,0.6,'b8 o3 g8 p2'],[1.4,0.6,'o3 h2 c1 g8'],[1.5,0.5,'w12 m4 r1'],[1.6,0.6,'o5 h1 c2'],[1.7,0.5,'b10 o3 p3 g10'],[1.8,0.5,'o5 h2 m3 r1 w10'],[1.9,0.45,'g14 o4 c2 b10 r1'],[2.05,0.45,'o6 h3 m4 r2 w12 b8']] },
  { id:18, region:'ruins', gold:120, hp:0.98,
    name:{ hu:'Kriptakert', en:'Crypt Garden' },
    tip:{ hu:'K\u00e9t bej\u00e1rat \u00e9s sz\u0171k\u00f6s kassza. Az als\u00f3 \u00fat hossz\u00fa: ott el\u00e9g kevesebb torony.',
          en:'Two entrances and a thin purse. The lower road is long: fewer towers will do there.' },
    paths:[[[-0.5,3],[3,3],[3,6],[7,6],[7,2],[11,2],[11,5],[15.5,5]],[[-0.5,8],[13,8],[13,5],[15.5,5]]],
    spots:[[12,6],[5,7],[12,4],[14,7],[5,5],[9,3],[3,7],[7,7],[2,4],[10,6],[9,1],[2,2],[6,3]],
    road:[[7,4],[10,8]],
    waves:[[1,0.8,'g10'],[1.1,0.7,'w8@1 g6'],[1.2,0.7,'o2 g8 | w6@1'],[1.3,0.6,'b8 | g8 p2@1'],[1.4,0.6,'g8 h1 c1 | o2@1'],[1.5,0.55,'w12 m2 | b8@1'],[1.6,0.55,'o3 h1 | g12 r1@1'],[1.7,0.5,'b10 g8 p2 | w10@1'],[1.8,0.5,'o4 h2 c1 | o3 m2 g6@1'],[1.9,0.45,'o3 b8 r1 | h2 o4 p2@1'],[2,0.45,'o5 h1 m3 | b10 o3 c2@1'],[2.1,0.4,'o6 h3 b8 r1 | o4 w10 m3 p2@1']] },
  { id:19, region:'ruins', gold:200, hp:1.35, breakT:14, flyDirect:true,
    name:{ hu:'Kormos lovagterem', en:'Sooty Knights\u2019 Hall' },
    tip:{ hu:'Tizenk\u00e9t hull\u00e1m, r\u00f6vid sz\u00fcnetek, egyenesen rep\u00fcl\u0151 denev\u00e9rek. Minden eddigi lecke kell.',
          en:'Twelve waves, short breaks, bats flying straight. Every lesson so far is needed.' },
    paths:[[[-0.5,6],[2,6],[2,2],[6,2],[6,6],[10,6],[10,2],[13,2],[13,4],[15.5,4]],[[8,9.5],[8,6],[10,6],[10,2],[13,2],[13,4],[15.5,4]]],
    spots:[[11,4],[8,5],[10,7],[11,1],[9,3],[4,3],[13,1],[1,4],[6,7],[9,1],[4,1],[3,5],[5,5]],
    road:[[10,5],[6,4]],
    waves:[[1,0.7,'g12'],[1.1,0.6,'w10 | g6@1'],[1.2,0.7,'o3 g8 m2'],[1.3,0.6,'b8 | w8 p2@1'],[1.4,0.6,'g10 h1 c1 | o2@1'],[1.5,0.5,'w12 b6 r1'],[1.6,0.55,'o3 h1 m2 | g10 c1@1'],[1.7,0.5,'b10 p2 | w12@1'],[1.8,0.5,'g12 o3 h1 r1 | b8 m2@1'],[1.9,0.45,'w14 o3 c2 | o3 h1 p2@1'],[2,0.45,'b12 g12 m3 | w12 r1@1'],[2.15,0.4,'o5 h2 b10 c2 r1 | g14 w12 o3 p3@1']] },
  { id:20, region:'ruins', gold:220, hp:1.35, breakT:16, flyDirect:true,
    name:{ hu:'Az utols\u00f3 b\u00e1stya', en:'The Last Bastion' },
    tip:{ hu:'Az utols\u00f3 csata: minden ellens\u00e9g, k\u00e9t bej\u00e1rat, tizenk\u00e9t hull\u00e1m. A kapu nem eshet el.',
          en:'The last battle: every foe, two entrances, twelve waves. The gate must not fall.' },
    paths:[[[-0.5,2],[3,2],[3,5],[6,5],[6,1],[10,1],[10,4],[13,4],[15.5,4]],[[-0.5,7],[11,7],[11,4],[13,4],[15.5,4]]],
    spots:[[12,5],[12,3],[10,5],[4,3],[4,6],[8,2],[6,6],[2,6],[2,3],[8,6],[4,1],[9,8],[2,1],[2,8]],
    road:[[3,4],[11,7],[6,2]], boss:1.0,
    waves:[[1,0.7,'g12 | w8@1'],[1.1,0.6,'o3 m2 | g10@1'],[1.2,0.6,'b8 w8 | h1 g8 p2@1'],[1.3,0.6,'o3 h1 c1 | b8@1'],[1.4,0.5,'w14 r1 | o3 g8@1'],[1.5,0.5,'b10 g10 m3 | w10 p2@1'],[1.6,0.5,'o4 h2 c2 | b8 r1@1'],[1.7,0.45,'g14 w10 m3 | o3 h1 p3@1'],[1.8,0.45,'b12 o3 r1 | g12 w10 c2@1'],[1.9,0.45,'o4 h2 g10 m3 | b10 p3@1'],[2,0.4,'w16 b10 r1 c2 | o4 h2 m3@1'],[2.15,0.4,'o5 h3 b12 g14 k1 | w16 o4 b10 r1 p3@1']] },
  // ---------------- Cliff coast ----------------
  { id:21, region:'coast', gold:210, hp:2.0,
    name:{ hu:'Hal\u00e1szfalu', en:'Fishers\u2019 Village' },
    tip:{ hu:'Az \u00fat \u00f6nmag\u00e1t keresztezi: a keresztez\u0151d\u00e9s mellett \u00e1ll\u00f3 torony k\u00e9tszer is l\u0151het ugyanarra a csapatra.',
          en:'The road crosses itself: a tower next to the crossing shoots the same pack twice.' },
    paths:[[[-0.5,3],[9,3],[9,7],[5,7],[5,1],[12,1],[12,5],[15.5,5]]],
    spots:[[7,5],[6,2],[4,4],[10,2],[11,4],[13,3],[10,6],[3,2],[7,8],[14,7],[2,4],[8,4]],
    road:[[9,5],[12,3]],
    waves:[[1,0.7,'g12 w6'],[1.1,0.6,'w10 b6'],[1.2,0.7,'o3 m2 g8'],[1.3,0.6,'p3 t12 g6'],[1.4,0.6,'o3 h1 c1 g8'],[1.5,0.5,'w12 b8 r1'],[1.6,0.55,'o4 h1 m3 g10'],[1.7,0.5,'b10 p3 c2 w8'],[1.8,0.45,'o4 h2 m3 r1 g10'],[1.9,0.45,'w14 b10 o3 c2 p2'],[2.05,0.4,'o5 h2 m4 r1 b10 g12']] },
  { id:22, region:'coast', gold:210, hp:1.52,
    name:{ hu:'Sir\u00e1lyb\u00e9rc', en:'Gull Crag' },
    tip:{ hu:'A 3. hull\u00e1mt\u00f3l a sziklaperemr\u0151l, \u00e9szak fel\u0151l is j\u00f6nnek, \u00e9s az az \u00fat sokkal r\u00f6videbb. A k\u00e9t \u00fat tal\u00e1lkoz\u00e1s\u00e1n\u00e1l egy C\u00f6l\u00f6ps\u00e1nc mindkett\u0151t feltartja.',
          en:'From wave 3 they also come down the cliff from the north, and that road is much shorter. A Palisade where the roads meet holds up both.' },
    paths:[[[-0.5,6],[3,6],[3,2],[7,2],[7,7],[11,7],[11,3],[15.5,3]],[[9,-0.5],[9,5],[11,5],[11,3],[15.5,3]]],
    spots:[[8,3],[10,4],[12,5],[5,4],[8,6],[13,2],[2,4],[5,1],[10,8],[12,1],[4,7],[6,8]],
    road:[[11,4],[5,2]],
    waves:[[1,0.7,'g12 w8'],[1.1,0.6,'w10 b6 g6'],[1.2,0.7,'o3 m2 | g8@1'],[1.3,0.6,'b8 p2 | w8@1'],[1.4,0.6,'o3 h1 c1 g8 | t12@1'],[1.5,0.55,'w12 m3 | b8 r1@1'],[1.6,0.5,'o4 h1 c2 | g12 m2@1'],[1.7,0.5,'b10 p3 g10 | o3 h1@1'],[1.8,0.45,'o4 m3 r1 w10 | b8 c2@1'],[1.9,0.45,'g14 o3 h2 p2 | w12 m3@1'],[2,0.42,'b12 o4 c2 r1 | o3 h2 g10@1'],[2.15,0.4,'o6 h2 m4 b10 | w14 o3 r1 p2@1']] },
  { id:23, region:'coast', gold:230, hp:1.46, breakT:14,
    name:{ hu:'Csemp\u00e9sz-\u00f6b\u00f6l', en:'Smugglers\u2019 Cove' },
    tip:{ hu:'H\u00e1rom bej\u00e1rat \u00e9s csak 14 m\u00e1sodperc sz\u00fcnet. Az \u00e9szaki \u00fat keresztezi a nyugatit: a keresztez\u0151d\u00e9sn\u00e9l \u00e9p\u00edts.',
          en:'Three entrances and only 14 seconds between waves. The northern road crosses the western one: build at the crossing.' },
    paths:[[[-0.5,1],[4,1],[4,4],[8,4],[8,1],[12,1],[12,5],[15.5,5]],[[2,9.5],[2,7],[12,7],[12,5],[15.5,5]],[[6,-0.5],[6,7],[12,7],[12,5],[15.5,5]]],
    spots:[[5,2],[7,2],[5,6],[7,5],[10,3],[11,6],[13,6],[14,3],[3,5],[2,3],[9,8],[13,3]],
    road:[[12,6],[6,3],[4,2]],
    waves:[[1,0.7,'g12'],[1.1,0.6,'w10 | g6@1'],[1.2,0.7,'o3 m2 | b6@2'],[1.3,0.6,'g10 p2 | w8@1 | t10@2'],[1.4,0.6,'o3 h1 c1 | b8@1'],[1.5,0.55,'w12 r1 | o2 h1@2'],[1.6,0.5,'b10 m3 | g10 c1@1 | w8@2'],[1.7,0.5,'o4 h1 p2 | b8 m2@2'],[1.8,0.45,'w12 c2 | o3 r1@1 | g10@2'],[1.9,0.45,'o4 h2 m3 | b10 p2@1 | w10@2'],[2,0.42,'g14 o3 c2 | o3 h1 r1@1 | b10@2'],[2.15,0.4,'o5 h2 m3 b8 | w12 p3@1 | o3 c2 r1@2']] },
  { id:24, region:'coast', gold:220, hp:1.64,
    name:{ hu:'Vil\u00e1g\u00edt\u00f3torony-fok', en:'Lighthouse Point' },
    tip:{ hu:'Hossz\u00fa kanyarg\u00f3s \u00fat, de az 5. hull\u00e1mt\u00f3l egy egyenes \u00f6sv\u00e9ny h\u00e1romszor is \u00e1tv\u00e1gja. Ott az ellens\u00e9g sokkal hamarabb a kapuhoz \u00e9r.',
          en:'A long winding road, but from wave 5 a straight trail cuts across it three times. Foes on it reach the gate far sooner.' },
    paths:[[[-0.5,7],[2,7],[2,1],[5,1],[5,7],[8,7],[8,1],[11,1],[11,6],[14,6],[14,2],[15.5,2]],[[-0.5,4],[11,4],[11,6],[14,6],[14,2],[15.5,2]]],
    spots:[[4,3],[4,5],[7,2],[7,5],[10,3],[10,5],[13,4],[12,7],[1,3],[6,8],[9,8],[12,2]],
    road:[[8,4],[14,4]],
    waves:[[1,0.7,'g14'],[1.1,0.6,'w12 g6'],[1.2,0.7,'o3 m2 g6'],[1.3,0.6,'b8 p3'],[1.4,0.6,'g8 | w10@1'],[1.5,0.55,'o3 h1 c1 | g8@1'],[1.6,0.5,'b10 r1 | m3 w6@1'],[1.7,0.5,'o4 h1 p2 | t14@1'],[1.8,0.45,'w12 b8 c2 | o2 h1@1'],[1.9,0.45,'o4 m3 r1 | g12 p2@1'],[2,0.42,'b12 o3 h2 c1 | w12 m2@1'],[2.1,0.4,'o5 h2 r1 g10 | b10 c2@1'],[2.2,0.38,'o5 h2 m4 b10 r1 | w14 o3 p3@1']] },
  { id:25, region:'coast', gold:240, hp:1.74, boss:1.15, siegeGold:1.3,
    name:{ hu:'Hajóroncs-z\u00e1tony', en:'Wreckers\u2019 Reef' },
    tip:{ hu:'K\u00e9t keresztez\u0151 \u00fat, \u00e9s az utols\u00f3 hull\u00e1mot a part hadvez\u00e9re vezeti, er\u0151sebben, mint b\u00e1rmikor. Tartogass r\u00e1 Lovasrohamot \u00e9s Harangsz\u00f3t.',
          en:'Two crossing roads, and the coast\u2019s warlord leads the last wave, stronger than ever. Save a Cavalry Charge and a Bell Toll for him.' },
    paths:[[[-0.5,1],[4,1],[4,7],[10,7],[10,3],[13,3],[13,5],[15.5,5]],[[-0.5,5],[7,5],[7,1],[10,1],[10,3],[13,3],[13,5],[15.5,5]]],
    spots:[[2,3],[5,3],[6,6],[8,4],[8,2],[11,5],[14,3],[12,2],[2,7],[8,8],[12,6],[6,3],[11,1]],
    road:[[10,5],[7,3]],
    waves:[[1,0.7,'g12 | w6@1'],[1.1,0.6,'o3 m2 | g8@1'],[1.2,0.6,'b8 w8 | p2 t10@1'],[1.3,0.6,'o3 h1 c1 | b8@1'],[1.4,0.5,'w14 r1 | o3 g8@1'],[1.5,0.5,'b10 g10 m3 | w10 p2@1'],[1.6,0.5,'o4 h2 c2 | b8 r1@1'],[1.7,0.45,'g14 w10 m3 | o3 h1 p3@1'],[1.8,0.45,'b12 o3 r1 | g12 w10 c2@1'],[1.9,0.45,'o4 h2 g10 m3 | b10 p3@1'],[2,0.4,'w16 b10 r1 c2 | o4 h2 m3@1'],[2.1,0.4,'o5 h2 m4 b10 | w14 o3 r1@1'],[2.25,0.38,'o5 h3 b12 m3 k1 | w16 o4 b10 r1 c2@1']] },
  // ---------------- Dark realm ----------------
  { id:26, region:'dark', gold:230, hp:1.08, flyDirect:true,
    name:{ hu:'Hamumez\u0151', en:'Ash Fields' },
    tip:{ hu:'\u00c9szakr\u00f3l \u00e9s d\u00e9lr\u0151l j\u00f6nnek, a k\u00e9t \u00fat k\u00f6z\u00e9pen keresztezi egym\u00e1st, a denev\u00e9rek pedig egyenesen a kapuhoz rep\u00fclnek.',
          en:'They come from the north and the south, the two roads cross in the middle, and the bats fly straight at the gate.' },
    paths:[[[2,-0.5],[2,3],[6,3],[6,7],[11,7],[11,4],[15.5,4]],[[4,9.5],[4,5],[9,5],[9,1],[13,1],[13,4],[15.5,4]]],
    spots:[[5,4],[7,4],[8,6],[10,3],[12,2],[10,6],[12,5],[4,2],[3,6],[7,1],[14,2],[1,2]],
    road:[[6,5],[11,5]],
    waves:[[1,0.7,'g12 | w6@1'],[1.1,0.6,'b8 | g10@1'],[1.2,0.6,'o3 m2 | b6 w6@1'],[1.3,0.6,'g10 p3 | o3 h1@1'],[1.4,0.55,'w12 c2 | b8 r1@1'],[1.5,0.5,'o4 h1 | g10 m3 t12@1'],[1.6,0.5,'b10 p2 c1 | o3 w10@1'],[1.7,0.45,'o4 h2 m3 | b10 r1@1'],[1.8,0.45,'w14 b8 c2 | o4 h1 p2@1'],[1.9,0.42,'o4 m3 r1 g10 | b12 c2@1'],[2,0.4,'b12 o4 h2 | w14 m3 p3@1'],[2.1,0.4,'o5 h2 c2 r1 | g14 o3 b8@1'],[2.25,0.38,'o6 h2 m4 b10 r1 | w16 o4 c2 p3@1']] },
  { id:27, region:'dark', gold:240, hp:1.18,
    name:{ hu:'L\u00e1vahasad\u00e9k', en:'Lava Rift' },
    tip:{ hu:'H\u00e1rom bej\u00e1rat. A d\u00e9li hasad\u00e9kb\u00f3l a 6. hull\u00e1mt\u00f3l j\u00f6nnek, \u00e9s onnan csak p\u00e1r l\u00e9p\u00e9s a kapu: \u00e9p\u00edts el\u0151re a kapu el\u00e9.',
          en:'Three entrances. From wave 6 they climb out of the southern rift, and from there the gate is only a few steps away: build in front of the gate early.' },
    paths:[[[-0.5,1],[5,1],[5,5],[10,5],[10,1],[13,1],[13,6],[15.5,6]],[[-0.5,3],[7,3],[7,7],[13,7],[13,6],[15.5,6]],[[11,9.5],[11,7],[13,7],[13,6],[15.5,6]]],
    spots:[[4,2],[6,4],[8,4],[9,6],[12,3],[14,4],[12,8],[10,8],[2,5],[8,2],[11,4],[6,6],[14,8]],
    road:[[3,3],[12,7]],
    waves:[[1,0.7,'g12 w6'],[1.1,0.6,'w10 | g8@1'],[1.2,0.6,'o3 m2 | b8@1'],[1.3,0.6,'g10 p2 | o3 h1@1'],[1.4,0.55,'b10 c1 | w12@1'],[1.5,0.5,'o3 h1 m2 | g8@1 | w6@2'],[1.6,0.5,'b10 r1 | o3 c2@1 | t14@2'],[1.7,0.45,'o4 h1 p2 | w12 m2@1 | b6@2'],[1.8,0.45,'g14 c2 | b10 o3@1 | w8@2'],[1.9,0.42,'o4 h2 m3 r1 | b10 p2@1 | g10@2'],[2,0.4,'w14 b10 c2 | o4 h1 m2@1 | o2 r1@2'],[2.1,0.4,'o5 h2 p3 | g14 b10@1 | w10 m2@2'],[2.2,0.38,'b14 o4 c2 r1 | o4 h2 m3@1 | w12 p2@2'],[2.35,0.36,'o6 h3 m4 b10 r1 | w16 o4 c2@1 | b10 o2 p3@2']] },
  { id:28, region:'dark', gold:250, hp:2.26,
    name:{ hu:'Fekete tornyok', en:'Black Spires' },
    tip:{ hu:'A fekete tornyok k\u00f6z\u00f6tt csak kilenc \u00e9p\u00edt\u0151hely van, de az \u00fat hurkot vet: a hurok belsej\u00e9b\u0151l egy torony k\u00e9tszer is l\u0151het.',
          en:'Only nine plots between the black spires, but the road loops: a tower inside the loop shoots everyone twice.' },
    paths:[[[-0.5,4],[9,4],[9,1],[6,1],[6,7],[12,7],[12,3],[15.5,3]],[[3,9.5],[3,6],[6,6],[6,7],[12,7],[12,3],[15.5,3]]],
    spots:[[7,3],[8,6],[5,5],[10,6],[11,4],[13,5],[8,2],[2,3],[4,8]],
    road:[[6,5],[12,5]],
    waves:[[1,0.7,'g12 w6'],[1.1,0.6,'w10 b6'],[1.2,0.7,'o3 m2 | g8@1'],[1.3,0.6,'b8 p3 | w8@1'],[1.4,0.6,'o3 h1 c1 | g10 t12@1'],[1.5,0.55,'w12 r1 | b8 m2@1'],[1.6,0.5,'o4 h1 c2 | w10@1'],[1.7,0.5,'b10 p3 g10 | o3 h1@1'],[1.8,0.45,'o4 m3 r1 | b10 c2@1'],[1.9,0.45,'w14 o3 h2 | g12 m3 p2@1'],[2,0.42,'b12 o4 c2 r1 | o3 h2 w10@1'],[2.15,0.4,'o6 h2 m4 b10 r1 | w14 o3 c2 p3@1']] },
  { id:29, region:'dark', gold:250, hp:0.96, breakT:14, flyDirect:true,
    name:{ hu:'\u00c1rnyak hídja', en:'Bridge of Shadows' },
    tip:{ hu:'H\u00e1rom bej\u00e1rat, r\u00f6vid sz\u00fcnetek, egyenesen rep\u00fcl\u0151 denev\u00e9rek. Az \u00e9szaki \u00e9s a d\u00e9li \u00fat egy hosszú hídon egyes\u00fcl: ott \u00e1ll\u00edtsd meg \u0151ket.',
          en:'Three entrances, short breaks, bats flying straight. The northern and southern roads meet on a long bridge: stop them there.' },
    paths:[[[-0.5,4],[3,4],[3,1],[8,1],[8,4],[15.5,4]],[[5,-0.5],[5,7],[12,7],[12,4],[15.5,4]],[[1,9.5],[1,6],[5,6],[5,7],[12,7],[12,4],[15.5,4]]],
    spots:[[4,2],[6,3],[7,5],[10,5],[10,3],[13,6],[13,3],[2,5],[3,7],[4,5],[9,8],[6,6],[1,2]],
    road:[[5,3],[8,7],[10,4]],
    waves:[[1,0.7,'g12'],[1.1,0.6,'w10 | g6@1'],[1.2,0.6,'b8 | o3 m2@1'],[1.3,0.6,'g10 p2 | w8@2'],[1.4,0.55,'o3 h1 c1 | b8@1 | g6@2'],[1.5,0.5,'w12 r1 | o3 h1@1'],[1.6,0.5,'b10 m3 | g10 c1@1 | t14@2'],[1.7,0.45,'o4 h1 p2 | w12@1 | b6@2'],[1.8,0.45,'g14 c2 | b10 o3 r1@1 | m3@2'],[1.9,0.42,'o4 h2 m3 | b10 p2@1 | w10@2'],[2,0.4,'w14 b10 c2 | o4 h1 r1@1 | g10@2'],[2.1,0.4,'o5 h2 p3 | g14 b10@1 | o3 m2@2'],[2.2,0.38,'b14 o4 c2 r1 | o4 h2 m3@1 | w12 p2@2'],[2.35,0.36,'o6 h3 m4 b10 r1 | w16 o4 c2@1 | b10 o3 p3@2']] },
  { id:30, region:'dark', gold:260, hp:1.08, breakT:16, flyDirect:true, boss:1.3,
    name:{ hu:'Az \u00c9jkir\u00e1ly kapuja', en:'The Night King\u2019s Gate' },
    tip:{ hu:'A kapu\u00e9rt v\u00edvott csata: h\u00e1rom bej\u00e1rat, tizen\u00f6t hull\u00e1m, \u00e9s a v\u00e9g\u00e9n k\u00e9t hadvez\u00e9r egyszerre, test\u0151rs\u00e9ggel. Tartsd meg a kaput.',
          en:'The battle for the gate: three entrances, fifteen waves, and at the end two warlords at once with their bodyguards. Hold the gate.' },
    paths:[[[-0.5,2],[4,2],[4,6],[8,6],[8,2],[11,2],[11,5],[15.5,5]],[[-0.5,4],[6,4],[6,8],[13,8],[13,5],[15.5,5]],[[6,-0.5],[6,4],[6,8],[13,8],[13,5],[15.5,5]]],
    spots:[[5,3],[7,3],[5,5],[7,5],[2,3],[10,4],[12,4],[12,7],[9,7],[14,7],[2,6],[9,1],[14,3],[10,6]],
    road:[[6,6],[13,6],[10,2]],
    waves:[[1,0.7,'g12 | w8@1'],[1.1,0.6,'o3 m2 | g10@1'],[1.2,0.6,'b8 w8 | p2 t10@2'],[1.3,0.6,'o3 h1 c1 | b8@1'],[1.4,0.55,'w14 r1 | o3 g8@2'],[1.5,0.5,'b10 g10 m3 | w10 p2@1'],[1.6,0.5,'o4 h2 c2 | b8 r1@1 | g8@2'],[1.7,0.45,'g14 w10 m3 | o3 h1 p3@2'],[1.8,0.45,'b12 o3 r1 | g12 w10 c2@1 | m2@2'],[1.9,0.42,'o4 h2 g10 m3 | b10 p3@1 | w10@2'],[2,0.4,'w16 b10 r1 c2 | o4 h2 m3@1 | b8@2'],[2.1,0.4,'o5 h2 m4 | w14 o3 r1@1 | b10 p2@2'],[2.2,0.38,'b14 o4 c2 r1 | o4 h2 m3@1 | g14 w8@2'],[2.3,0.36,'o6 h3 m4 b10 | w16 o4 c2 r1@1 | b10 o3 p3@2'],[2.45,0.34,'o5 h3 m4 k1 | w14 o4 b10 r1@1 | o4 h2 m3 k1 c2@2']] },
  // ---------------- Scorched Sands (after the Night King's Gate: the southern desert host marches) ----------------
  { id:31, region:'desert', gold:250, hp:1.8,
    name:{ hu:'Karav\u00e1n\u00fat', en:'Caravan Road' },
    tip:{ hu:'A sivatagi sereg a karav\u00e1n\u00faton j\u00f6n, a 4. hull\u00e1mt\u00f3l d\u00e9l fel\u0151l is. A kapu el\u0151tti szakaszon mindk\u00e9t \u00fat \u00e1tmegy: ott \u00e9rdemes C\u00f6l\u00f6ps\u00e1ncot \u00e1ll\u00edtani. A pajzsosok pajzsa a nyilat felfogja, a var\u00e1zslatot nem.',
          en:'The desert host marches up the caravan road, and from wave 4 from the south too. Both roads run through the stretch in front of the gate: a good place for a Palisade. The shieldbearers\u2019 shields stop arrows, not magic.' },
    paths:[[[-0.5,2],[3,2],[3,6],[7,6],[7,2],[10,2],[10,6],[13,6],[13,4],[15.5,4]],[[8,9.5],[8,8],[11,8],[11,6],[13,6],[13,4],[15.5,4]]],
    spots:[[5,4],[8,4],[9,5],[2,4],[4,1],[8,1],[11,4],[12,3],[12,5],[5,7],[10,7],[14,6]],
    road:[[13,5],[3,4],[7,4]],
    waves:[[1,0.7,'g12 w8'],[1.1,0.6,'o3 m2 g8'],[1.2,0.6,'s3 g8'],[1.3,0.6,'o3 h1 c1 | g8 s2@1'],[1.4,0.55,'w12 p2 | s3@1'],[1.5,0.5,'b10 r1 | o3 h1@1'],[1.6,0.5,'g14 s3 c2 | w10@1'],[1.7,0.45,'o4 h2 p3 | b8 s2@1'],[1.8,0.45,'w14 b8 r1 | o3 s3@1'],[1.95,0.42,'o4 h2 c2 s3 | b10 p2@1'],[2.1,0.4,'b12 o4 s4 r1 | w14 o3@1'],[2.25,0.38,'o6 h2 s5 b10 | w16 o4 c2 r1@1']] },
  { id:32, region:'desert', gold:260, hp:1.1, breakT:16, oneHp:0.6,
    name:{ hu:'Csontmez\u0151', en:'Bone Flats' },
    tip:{ hu:'H\u00e1rom bej\u00e1rat. A 7. hull\u00e1mt\u00f3l d\u00e9lr\u0151l, k\u00f6zvetlen\u00fcl a kapu mell\u0151l is j\u00f6nnek: hagyj ott is egy tornyot. A homokg\u00f3lem k\u00e9t homokfi\u00f3k\u00e1ra esik sz\u00e9t.',
          en:'Three entrances. From wave 7 they also come from the south, right next to the gate: keep a tower there too. A sand golem falls apart into two sandlings.' },
    paths:[[[-0.5,1],[5,1],[5,4],[2,4],[2,7],[9,7],[9,3],[12,3],[12,6],[15.5,6]],[[7,-0.5],[7,5],[9,5],[9,3],[12,3],[12,6],[15.5,6]],[[14,9.5],[14,6],[15.5,6]]],
    spots:[[3,2],[4,5],[6,3],[8,4],[8,6],[10,5],[11,2],[13,4],[13,7],[3,6],[6,6],[11,7]],
    road:[[12,4],[7,3],[9,6]],
    waves:[[1,0.7,'g12 w6'],[1.1,0.6,'w10 s3'],[1.2,0.6,'d2 g6 | g8@1'],[1.3,0.6,'b8 p2 | w8 s2@1'],[1.4,0.55,'o3 h1 c1 | d2@1'],[1.5,0.5,'w12 r1 | b8 s3@1'],[1.6,0.5,'d3 h1 | g10 c1@1 | w6@2'],[1.7,0.45,'b10 p3 | o3 s3@1 | t12@2'],[1.8,0.45,'g14 s3 r1 | b10 c2@1 | w8@2'],[1.9,0.42,'d3 h2 m3 | w12 p2@1 | b6@2'],[2.05,0.4,'b12 o4 c2 r1 | d3 h2 s2@1 | w10@2'],[2.2,0.38,'o5 h2 s4 p3 | b12 d2 w12@1 | o2 m2@2'],[2.35,0.36,'d4 h3 s4 b10 r1 | w16 o4 c2@1 | b8 d2 p2@2']] },
  { id:33, region:'desert', gold:260, hp:1.6, flyDirect:true,
    name:{ hu:'D\u00e9lib\u00e1bos o\u00e1zis', en:'Mirage Oasis' },
    tip:{ hu:'K\u00e9t \u00fat, amely k\u00e9tszer is keresztezi egym\u00e1st, a denev\u00e9rek pedig egyenesen a kapuhoz rep\u00fclnek. A keresztez\u0151d\u00e9sek mellett \u00e1ll\u00f3 torony mindk\u00e9t utat l\u0151.',
          en:'Two roads that cross each other twice, and the bats fly straight at the gate. A tower next to a crossing shoots at both roads.' },
    paths:[[[-0.5,3],[4,3],[4,7],[8,7],[8,1],[12,1],[12,5],[15.5,5]],[[6,9.5],[6,4],[10,4],[10,7],[13,7],[13,5],[15.5,5]]],
    spots:[[2,2],[5,5],[7,5],[7,2],[9,6],[11,5],[10,2],[11,8],[14,6],[3,5],[5,8],[14,3],[9,3]],
    road:[[6,6],[12,3],[13,6]],
    waves:[[1,0.7,'g12 | w6@1'],[1.1,0.6,'b8 | g10 s2@1'],[1.2,0.6,'o3 s2 | b6 w6@1'],[1.3,0.6,'g10 d2 | o3 h1@1'],[1.4,0.55,'w12 c2 | b8 r1@1'],[1.5,0.5,'o4 h1 | g10 s3 t12@1'],[1.6,0.5,'b10 d2 c1 | o3 w10@1'],[1.7,0.45,'o4 h2 s3 | b10 r1@1'],[1.8,0.45,'w14 b8 c2 | d3 h1 p2@1'],[1.95,0.42,'o4 s3 r1 g10 | b12 c2@1'],[2.1,0.4,'b12 d3 h2 | w14 s3 p3@1'],[2.25,0.38,'o5 h2 c2 r1 | g14 d3 b10@1'],[2.4,0.36,'o6 h2 s4 b12 r1 | w16 d3 c2 p3@1']] },
  { id:34, region:'desert', gold:270, hp:1.95, breakT:18, siegeGold:1.6, hardHp:1.3,
    name:{ hu:'Homokba s\u00fcllyedt templom', en:'Sunken Temple' },
    tip:{ hu:'Csak t\u00edz \u00e9p\u00edt\u0151hely a templom romjai k\u00f6z\u00f6tt, de az \u00fat k\u00e9tszer is visszakanyarodik: a bels\u0151 helyekr\u0151l egy torony h\u00e1rom szakaszt is l\u0151het.',
          en:'Only ten plots among the temple ruins, but the road doubles back twice: a tower on an inner plot covers three stretches.' },
    paths:[[[-0.5,7],[3,7],[3,1],[12,1],[12,4],[6,4],[6,7],[14,7],[14,3],[15.5,3]],[[9,9.5],[9,7],[14,7],[14,3],[15.5,3]],[[-0.5,4],[3,4],[3,1],[12,1],[12,4],[6,4],[6,7],[14,7],[14,3],[15.5,3]]],
    spots:[[4,5],[8,3],[9,5],[13,5],[2,3],[11,3],[7,6],[11,6],[5,2],[10,8]],
    road:[[14,5],[6,5],[3,3]],
    waves:[[1,0.7,'g12 w6'],[1.1,0.6,'w10 b6'],[1.2,0.7,'o3 s2 | g8@2'],[1.3,0.6,'b8 d2 | w8@2'],[1.4,0.6,'o3 h1 c1 | g10 t12@2'],[1.5,0.55,'w12 r1 | b6@1'],[1.6,0.5,'d3 h1 c2 | s2@1 | w10@2'],[1.7,0.5,'b10 p3 g10 | o3 h1@2'],[1.8,0.45,'o4 s3 r1 | b8@1 | c2 w8@2'],[1.9,0.45,'w14 d3 h2 | s3@1 | g12 p2@2'],[2.05,0.42,'b12 o4 c2 r1 | d2 h1@1 | w10@2'],[2.2,0.4,'o5 h2 s4 | b10@1 | w14 d3 p3@2'],[2.35,0.38,'b14 d4 c2 r1 | o3 s2@1 | o4 h2 m3@2'],[2.5,0.36,'o6 h3 s4 b10 r1 | d3 h1 r1@1 | w16 o4 c2 p3@2']] },
  { id:35, region:'desert', gold:280, hp:1.3, breakT:16, flyDirect:true, boss:1.45, oneHp:0.85,
    name:{ hu:'A homokvihar tr\u00f3nja', en:'Throne of the Sandstorm' },
    tip:{ hu:'A sivatag ura maga j\u00f6n: h\u00e1rom bej\u00e1rat, tizen\u00f6t hull\u00e1m, \u00e9s a v\u00e9g\u00e9n k\u00e9t hadvez\u00e9r, minden eddigin\u00e9l er\u0151sebben. Tartogasd r\u00e1juk a k\u00e9pess\u00e9geidet.',
          en:'The lord of the desert comes himself: three entrances, fifteen waves, and at the end two warlords, stronger than ever before. Save your abilities for them.' },
    paths:[[[-0.5,1],[6,1],[6,4],[2,4],[2,7],[10,7],[10,3],[13,3],[13,6],[15.5,6]],[[8,-0.5],[8,5],[10,5],[10,3],[13,3],[13,6],[15.5,6]],[[4,9.5],[4,7],[10,7],[10,3],[13,3],[13,6],[15.5,6]]],
    spots:[[4,2],[7,3],[4,5],[7,6],[9,6],[11,5],[12,2],[14,4],[14,7],[3,8],[9,2],[5,6],[1,2],[12,8]],
    road:[[10,4],[13,5],[6,3]],
    waves:[[1,0.7,'g12 | w8@1'],[1.1,0.6,'o3 s2 | g10@2'],[1.2,0.6,'b8 w8 | d2 t10@1'],[1.3,0.6,'o3 h1 c1 | b8@2'],[1.4,0.55,'w14 r1 | s3 g8@1'],[1.5,0.5,'b10 g10 m3 | w10 d2@2'],[1.6,0.5,'o4 h2 c2 | b8 r1@1 | g8 s2@2'],[1.7,0.45,'g14 w10 s3 | d3 h1 p3@1'],[1.8,0.45,'b12 o3 r1 | g12 w10 c2@2 | s2@1'],[1.95,0.42,'d3 h2 g10 m3 | b10 p3@1 | w10@2'],[2.1,0.4,'w16 b10 r1 c2 | o4 h2 s3@2 | b8@1'],[2.25,0.4,'d4 h2 m4 | w14 o3 r1@1 | b10 s3@2'],[2.4,0.38,'b14 o4 c2 r1 | d3 h2 s3@2 | g14 w8@1'],[2.55,0.36,'o6 h3 s4 b10 | w16 d3 c2 r1@1 | b10 o3 p3@2'],[2.7,0.34,'o5 h3 s4 k1 | w14 d4 b10 r1@1 | o4 h2 m3 k1 c2@2']] },
];

// expand the compact wave strings into { hp, interval, lanes:[[{type,path}...]...] }
function parseWave(w){ const [hp,interval,src]=w;
  const lanes=src.split('|').map((lane)=>{ const q=[];
    for (const tok of lane.trim().split(/\s+/)){ const m=/^([a-z])(\d+)(?:@(\d+))?$/.exec(tok);
      if (!m || !FOE_CODES[m[1]]) throw new Error('bad wave token '+tok);
      for (let i=0;i<+m[2];i++) q.push({ type:FOE_CODES[m[1]], path:+(m[3]||0) }); }
    return q; });
  return { hp, interval, lanes }; }
const LEVELS = LEVEL_DEFS.map((d)=>{
  const waves=d.waves.map(parseWave);
  // first wave that uses each path (paths other than 0 get a warning mark before it)
  const opens=d.paths.map((_,pi)=>{ const i=waves.findIndex((w)=>w.lanes.some((l)=>l.some((s)=>s.path===pi))); return i<0?0:i; });
  return Object.assign({ lives:20, breakT:20, flyDirect:false, hp:1, road:[], boss:1 }, d, { waves, opens }); });
// ---- Endless / Survival mode (map header button, opens after level 10) ----
// One arena (the Throne of the Sandstorm roads), waves generated without end: each one tougher and larger, a second
// entrance from wave 4, a third from wave 7, a warlord every 10th wave. The best wave reached is kept in localStorage.
const ENDLESS_ID = 100, ENDLESS_UNLOCK = 10;
// type -> [first wave index it can appear in, budget cost]
const ENDLESS_POOL = { g:[0,1], w:[0,0.7], b:[2,1.3], o:[3,3], m:[4,2.6], s:[5,3], p:[6,2.2], h:[7,3.4], c:[8,3.4], d:[9,4.4], r:[11,9] };
function endlessRng(seed){ let x=seed>>>0||1; return ()=>{ x=(x*1664525+1013904223)>>>0; return x/4294967296; }; }
// wave n (0-based) as a compact wave string, then parsed like the hand-made ones
function endlessWaveSrc(n){ const R=endlessRng(n*7919+101), nl=n>=6?3:n>=3?2:1;
  const hp=Math.round((1+0.085*n+0.0016*n*n)*100)/100, interval=Math.max(0.3,Math.round((0.7-0.01*n)*100)/100);
  const budget=10+n*2.3, open=Object.keys(ENDLESS_POOL).filter((k)=>ENDLESS_POOL[k][0]<=n), lanes=[];
  for (let li=0;li<nl;li++){ const share=budget*(li===0?1.3:0.85)/(nl===1?1.3:1.3+0.85*(nl-1)), toks={};
    const kinds=2+(n>=8&&R()<0.6?1:0);
    for (let k=0;k<kinds;k++){ const ty=open[Math.floor(R()*open.length)], c=ENDLESS_POOL[ty][1];
      let cnt=Math.max(1,Math.round(share/kinds/c)); if (ty==='r') cnt=Math.min(cnt,1+Math.floor(n/25)); toks[ty]=(toks[ty]||0)+cnt; }
    if (li===0&&n%10===9) toks.k=1+Math.floor(n/30);
    lanes.push(Object.keys(toks).map((ty)=>ty+toks[ty]+(li?'@'+li:'')).join(' ')); }
  return [hp,interval,lanes.join(' | ')]; }
const endlessWave=(n)=>parseWave(endlessWaveSrc(n));
const ENDLESS_LEVEL = (()=>{ const L35=LEVEL_DEFS.find((d)=>d.id===35);
  return Object.assign({ lives:20, hp:1, boss:1 }, { id:ENDLESS_ID, region:'desert', bg:'bg35', gold:300, breakT:12, flyDirect:true, endless:true,
    name:{ hu:'V\u00e9gtelen d\u0171n\u00e9k', en:'Endless Dunes' },
    tip:{ hu:'V\u00e9gtelen hull\u00e1mok, mindegyik er\u0151sebb az el\u0151z\u0151n\u00e9l, minden 10. hull\u00e1mban hadvez\u00e9rrel. Meddig tartod a kaput?',
          en:'Endless waves, each one tougher than the last, with a warlord every 10th wave. How long can you hold the gate?' },
    paths:L35.paths, spots:L35.spots, road:L35.road, waves:[0,1,2].map(endlessWave), opens:[0,3,6] }); })();
const levelById = (id)=>+id===ENDLESS_ID?ENDLESS_LEVEL:(LEVELS.find((l)=>l.id===+id) || LEVELS[0]);
// stars by lives left: 3 = at least 90% kept, 2 = at least half, 1 = any win
function starsFor(lv, lifeLeft){ if (lifeLeft<=0) return 0;
  if (lifeLeft>=Math.ceil(lv.lives*0.9)) return 3; if (lifeLeft>=Math.ceil(lv.lives*0.5)) return 2; return 1; }
