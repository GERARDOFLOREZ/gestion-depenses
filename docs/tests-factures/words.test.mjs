import { numberToFrench as f, amountInWords as a } from '../../src/utils/amountWords.js';
const t = [[0,'zéro'],[16,'seize'],[21,'vingt et un'],[71,'soixante et onze'],[77,'soixante-dix-sept'],[80,'quatre-vingts'],[81,'quatre-vingt-un'],[91,'quatre-vingt-onze'],[100,'cent'],[200,'deux cents'],[201,'deux cent un'],[380,'trois cent quatre-vingts'],[1000,'mille'],[1200,'mille deux cents'],[2000,'deux mille'],[2080,'deux mille quatre-vingts'],[80000,'quatre-vingt mille'],[200000,'deux cent mille'],[1000000,'un million'],[80000000,'quatre-vingts millions'],[1234567,'un million deux cent trente-quatre mille cinq cent soixante-sept']];
let bad = 0;
for (const [n, e] of t) if (f(n) !== e) { bad++; console.log('KO', n, f(n), '!=', e); }
const w = [[570,'MAD','Cinq cent soixante-dix dirhams'],[34.2,'MAD','Trente-quatre dirhams et vingt centimes'],[1,'EUR','Un euro'],[1.01,'EUR','Un euro et un centime']];
for (const [v, c, e] of w) if (a(v, c) !== e) { bad++; console.log('KO', v, a(v, c)); }
console.log(bad ? 'ECHEC' : 'OK montant en lettres'); process.exit(bad ? 1 : 0);
