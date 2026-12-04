/* Logique de l'outil de relance terrassement : fonctions pures, sans accès au réseau. */
var Relance = (function () {
  'use strict';

  var GENERIC = "Avez-vous besoin que je vienne faire l'implantation, ou allez-vous faire le terrassement ?";
  var NO_ANSWER = /pas de r[ée]ponse|r[ée]pondeur|injoignable|ne r[ée]pond pas/i;
  var DONE = /\b(trt|terrassement)\s+(termin[ée]e?|fait|ok|r[ée]alis[ée])/i;
  var L = '(?<![a-zà-ÿ])', R_ = '(?![a-zà-ÿ])';
  var MONTHS = [
    ['janvier', 'janv', 'jan'], ['février', 'fevrier', 'févr', 'fevr', 'fév', 'fev'], ['mars'],
    ['avril', 'avr'], ['mai'], ['juin'], ['juillet', 'juil'], ['août', 'aout'],
    ['septembre', 'sept', 'sep'], ['octobre', 'oct'], ['novembre', 'nov'], ['décembre', 'decembre', 'déc', 'dec']
  ];
  var MONTH_RE = MONTHS.reduce(function (a, m) { return a.concat(m); }, []).join('|');

  function norm(s) { return String(s == null ? '' : s).trim(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ddmm(d) { return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); }
  function monthIndex(w) {
    w = w.toLowerCase();
    for (var i = 0; i < 12; i++) if (MONTHS[i].indexOf(w) >= 0) return i + 1;
    return 0;
  }
  function cap(w) { return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }

  /* Lit les lignes de l'export (tableau de tableaux) et rend les affaires. */
  function parseReport(rows) {
    var h = -1;
    for (var i = 0; i < rows.length; i++) {
      if ((rows[i] || []).some(function (c) { return norm(c) === "Nom de l'opportunité"; })) { h = i; break; }
    }
    if (h < 0) throw new Error("Colonne « Nom de l'opportunité » introuvable : est-ce bien l'export du rapport ?");
    var head = rows[h].map(norm);
    var col = function (re) { for (var j = 0; j < head.length; j++) if (re.test(head[j])) return j; return -1; };
    var cOpp = head.indexOf("Nom de l'opportunité");
    var cDpt = col(/^Dpt/i), cImpl = col(/^Implantation faite/i);
    var cCom = col(/^Commentaire Terrassement/i), cTel = col(/t[ée]l[ée]phone|mobile/i);
    var affaires = [];
    for (var k = h + 1; k < rows.length; k++) {
      var r = rows[k] || [], opp = norm(r[cOpp]);
      if (!opp) continue;
      var m = opp.match(/^(\d+)_(?:[A-Z]\d*_)?(.+)$/);
      affaires.push({
        opp: opp, num: m ? m[1] : '', name: m ? m[2].trim() : opp,
        dpt: cDpt >= 0 ? norm(r[cDpt]) : '', impl: cImpl >= 0 ? norm(r[cImpl]) : '',
        comment: cCom >= 0 ? norm(r[cCom]) : '', phone: cTel >= 0 ? norm(r[cTel]) : ''
      });
    }
    return { affaires: affaires, hasPhone: cTel >= 0 };
  }

  /* Un client = même nom et même téléphone (les homonymes à numéros différents restent séparés). */
  function groupClients(affaires) {
    var map = {}, out = [];
    affaires.forEach(function (a) {
      var key = a.name.toUpperCase() + '|' + a.phone.replace(/\D/g, '').slice(-9);
      if (!map[key]) {
        map[key] = { key: key, name: a.name, phone: a.phone, dpt: a.dpt, num: a.num, comment: '', affaires: [] };
        out.push(map[key]);
      }
      var c = map[key];
      c.affaires.push(a);
      if (!c.comment && a.comment) c.comment = a.comment;
    });
    return out;
  }

  function normPhone(s) {
    var d = norm(s).replace(/\D/g, '');
    if (d.indexOf('33') === 0 && d.length === 11) d = '0' + d.slice(2);
    if (d.length === 9) d = '0' + d;
    if (d.length !== 10) return { e164: '', landline: false };
    return { e164: '+33' + d.slice(1), landline: /^0[1-59]/.test(d) };
  }

  /* Partie du commentaire écrite aujourd'hui, ou null. */
  function todayPart(comment, today) {
    var m = norm(comment).match(/^(\d{1,2})\/(\d{1,2})\s*:\s*(.*)$/);
    if (!m || +m[1] !== today.getDate() || +m[2] !== today.getMonth() + 1) return null;
    return m[3].split(/\s-\s*\d{1,2}\/\d{1,2}\s*:/)[0];
  }

  function classify(client, today) {
    var tp = todayPart(client.comment, today);
    if (tp !== null) {
      var first = tp.split(' - ')[0];
      if (!NO_ANSWER.test(first)) return 'today';
    } else if (DONE.test(norm(client.comment).split(/\s-\s*\d{1,2}\/\d{1,2}\s*:/)[0])) {
      return 'done';
    }
    if (normPhone(client.phone).landline) return 'landline';
    return 'todo';
  }

  /* Repère une période (« fin novembre », « mi janvier », « debut 2027 »…) et dit si elle est passée. */
  function findPeriod(text, today) {
    var t = norm(text), m, mod, label, month, year;
    var re1 = new RegExp(L + "(fin|mi|d[ée]but)[\\s-]*d'ann[ée]e" + R_, 'i');
    var re2 = new RegExp(L + '(?:(fin|mi|d[ée]but)[\\s-]+)?(' + MONTH_RE + ')(?:\\s*-\\s*(' + MONTH_RE + '))?' + R_ + '(?:\\s+(20\\d\\d))?', 'i');
    var re3 = new RegExp(L + '(fin|mi|d[ée]but)\\s+(20\\d\\d)' + R_, 'i');
    if ((m = t.match(re1))) {
      mod = m[1].toLowerCase().replace('debut', 'début'); month = 12;
      label = 'en ' + mod + " d'année";
    } else if ((m = t.match(re3))) {
      mod = m[1].toLowerCase().replace('debut', 'début'); year = +m[2];
      month = mod === 'début' ? 1 : mod === 'mi' ? 6 : 12;
      label = mod + ' ' + year;
    } else if ((m = t.match(re2))) {
      mod = m[1] ? m[1].toLowerCase().replace('debut', 'début') : '';
      var m1 = monthIndex(m[2]), m2 = m[3] ? monthIndex(m[3]) : 0;
      month = m2 || m1; year = m[4] ? +m[4] : 0;
      var name = MONTHS[m1 - 1][0] + (m2 ? '-' + MONTHS[m2 - 1][0] : '');
      label = (mod === 'mi' ? 'mi-' : mod ? mod + ' ' : 'en ') + name + (year ? ' ' + year : '');
    } else {
      return null;
    }
    var tm = today.getMonth() + 1, ty = today.getFullYear(), past;
    if (year && year !== ty) past = year < ty;
    else if (!year && month !== tm) past = ((month - tm + 12) % 12) >= 6;
    else if (month !== tm) past = month < tm;
    else past = mod === 'début' || (mod === 'mi' && today.getDate() >= 15) || (!mod && false);
    return { label: label, past: past };
  }

  function buildQuestion(comment, today) {
    var c = norm(comment), m;
    var tp = todayPart(c, today);
    var rest = tp !== null ? c.replace(/^\d{1,2}\/\d{1,2}\s*:\s*/, '') : c;
    if ((m = rest.match(/rdv\s+impl\w*\s+(?:le\s+)?(\d{1,2}\/\d{1,2})/i))) {
      return "L'implantation du " + m[1] + ' est-elle faite ? Où en est le terrassement ?';
    }
    var p = findPeriod(rest, today);
    if (p) return p.past ? 'Le terrassement prévu ' + p.label + ' est-il fait ?' : 'Le terrassement est-il toujours prévu ' + p.label + ' ?';
    var stripped = rest.replace(/\d{1,2}\/\d{1,2}\s*:/g, ' ').replace(new RegExp(NO_ANSWER.source, 'gi'), ' ').replace(/msg|message|[\s,./-]+/gi, '');
    if (!stripped) return GENERIC;
    return 'Où en est le terrassement ?';
  }

  function lastName(full) {
    return norm(full).split(/\s+/).filter(function (w) { return w === w.toUpperCase() && /[A-Z]/.test(w); })
      .map(function (w) { return w.split('-').map(cap).join('-'); }).join(' ') || norm(full);
  }

  function buildSms(client, civ, today, sender, company) {
    sender = sender == null ? 'M. NEX' : norm(sender);
    company = company == null ? 'Triangle Energie' : norm(company);
    var sig = sender + (company ? ' de ' + company : '');
    return 'Bonjour ' + (civ || 'Monsieur') + ' ' + lastName(client.name) + ', ' + sig + '. ' +
      buildQuestion(client.comment, today) + " N'hésitez pas à m'appeler ou à répondre à ce SMS.";
  }

  function buildComment(reply, old, date) {
    reply = norm(reply);
    if (!reply) return '';
    old = norm(old);
    return date + ' : ' + reply + (old ? ' - ' + old : '');
  }

  return {
    GENERIC: GENERIC, parseReport: parseReport, groupClients: groupClients, classify: classify,
    buildQuestion: buildQuestion, buildSms: buildSms, buildComment: buildComment,
    normPhone: normPhone, lastName: lastName, ddmm: ddmm
  };
})();
if (typeof module !== 'undefined') module.exports = Relance;
