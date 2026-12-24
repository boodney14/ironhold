'use strict';
/* Ironhold level data. 20 levels in 5 regions of 4. Everything a level needs lives here:
 * - paths: one or more waypoint lists on the 16x9 grid (cell centres are integers, -0.5 / 15.5 / 9.5
 *   are just outside the board). Every path ends at the keep gate on the right edge; a second path
 *   joins the first one somewhere along it. A path is "opened" by the first wave that uses it.
 * - spots: fixed build plots [col,row].
 * - waves: [hpMul, spawnInterval, 'groups']. Groups: letter + count (+ '@pathIndex'), e.g. 'g8 w5@1'.
 *   Letters: g goblin, w wolf, o ogre, b bat (blood bat), h healer (quacksalver), m mercenary,
 *   r battering ram, p plague-bearer (releases rats when it dies), t rat, c cultist, k warlord (boss).
 *   ' | ' splits a wave into lanes that spawn at the same time (e.g. both entrances at once).
 * - hp: level-wide HP multiplier on top of the per-wave one (the main balance knob).
 * - road: road plots [col,row] ON the road; only the Palisade can be built there (blocks ground foes).
 * - boss: warlord strength on this level (HP multiplier; below 1 = the weaker form of the region finales).
 * - siegeGold: extra start-gold multiplier for the siege challenge only (default 1).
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
];
const FOE_CODES = { g:'goblin', w:'wolf', o:'ogre', b:'bat', h:'healer', m:'merc', r:'ram', p:'plague', t:'rat', c:'cultist', k:'warlord' };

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
const levelById = (id)=>LEVELS.find((l)=>l.id===+id) || LEVELS[0];
// stars by lives left: 3 = at least 90% kept, 2 = at least half, 1 = any win
function starsFor(lv, lifeLeft){ if (lifeLeft<=0) return 0;
  if (lifeLeft>=Math.ceil(lv.lives*0.9)) return 3; if (lifeLeft>=Math.ceil(lv.lives*0.5)) return 2; return 1; }
