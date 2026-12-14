/* Painel online do Point da Carne: lê os números que o computador da loja envia para o Supabase. Só leitura. */
'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v, d = 3) => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
const pct = (v) => num(v, 1) + '%';
const diaLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hoje = () => diaLocal(new Date());
const addDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return diaLocal(d); };
const dataBR = (iso) => iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('pt-BR') : '';
const horaBR = (iso) => iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', vale: 'Vale-alimentação', fiado: 'Fiado' };

const CFG = () => ({ url: ((window.PAINEL && PAINEL.url) || localStorage.getItem('p-url') || '').replace(/\/+$/, ''), chave: (window.PAINEL && PAINEL.chave) || localStorage.getItem('p-chave') || '' });
const S = { aba: 'dia', dia: hoje(), mes: hoje().slice(0, 7), eu: null };

/* ---------- acesso ---------- */
function sessao() { try { return JSON.parse(localStorage.getItem('p-sessao') || 'null'); } catch (e) { return null; } }
async function auth(corpo, tipo) {
  const r = await fetch(`${CFG().url}/auth/v1/token?grant_type=${tipo}`, { method: 'POST', headers: { apikey: CFG().chave, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description === 'Invalid login credentials' ? 'E-mail ou senha errados' : (j.error_description || j.msg || 'erro ' + r.status));
  return { access: j.access_token, refresh: j.refresh_token, expira: Date.now() + (j.expires_in || 3600) * 1000 - 60000, userId: j.user && j.user.id };
}
async function token() {
  let s = sessao(); if (!s) throw new Error('entrar');
  if (Date.now() > s.expira) {
    try { const n = await auth({ refresh_token: s.refresh }, 'refresh_token'); s = { ...s, ...n }; localStorage.setItem('p-sessao', JSON.stringify(s)); }
    catch (e) { if (/fetch/i.test(e.message)) throw e; localStorage.removeItem('p-sessao'); throw new Error('entrar'); }
  }
  return s;
}
async function api(caminho) {
  const s = await token();
  const r = await fetch(CFG().url + caminho, { headers: { apikey: CFG().chave, Authorization: 'Bearer ' + s.access } });
  if (r.status === 401) { s.expira = 0; localStorage.setItem('p-sessao', JSON.stringify(s)); return api(caminho); }
  if (!r.ok) throw new Error('erro ' + r.status);
  return r.json();
}

function telaLogin(msg = '') {
  const c = CFG(), semCfg = !(window.PAINEL && PAINEL.url && PAINEL.chave);
  $('#app').innerHTML = `<div class="login card"><h2>Point da Carne · Painel</h2><p class="muted small">Relatórios da loja. Entre com o seu usuário (gestor ou gerente).</p>
    ${msg ? `<div class="alert bad">${esc(msg)}</div>` : ''}
    ${semCfg ? `<label>Endereço do projeto (Supabase)</label><input id="l-url" value="${esc(c.url)}" placeholder="https://xxxx.supabase.co"><label>Chave pública</label><input id="l-chave" value="${esc(c.chave)}">` : ''}
    <label>E-mail</label><input id="l-email" type="email" autocomplete="username"><label>Senha</label><input id="l-senha" type="password" autocomplete="current-password">
    <button class="btn p" id="l-ok">Entrar</button></div>`;
  const entrar = async () => {
    if (semCfg) { localStorage.setItem('p-url', $('#l-url').value.trim()); localStorage.setItem('p-chave', $('#l-chave').value.trim()); }
    $('#l-ok').disabled = true;
    try {
      const s = await auth({ email: $('#l-email').value.trim(), password: $('#l-senha').value }, 'password');
      localStorage.setItem('p-sessao', JSON.stringify(s));
      await iniciar();
    } catch (e) { telaLogin(/fetch/i.test(e.message) ? 'Sem internet ou endereço errado' : e.message); }
  };
  $('#l-ok').onclick = entrar; $('#l-senha').onkeydown = (e) => { if (e.key === 'Enter') entrar(); };
}
function sair() { localStorage.removeItem('p-sessao'); S.eu = null; telaLogin(); }

/* ---------- desenho ---------- */
function moldura(corpo, sit) {
  const atual = sit && sit.atualizado;
  const minutos = atual ? Math.round((Date.now() - new Date(atual)) / 60000) : null;
  return `<header><div><b>${esc((sit && sit.dados.loja) || 'Point da Carne')}</b><small>${esc(S.eu.nome || '')} · ${esc(S.eu.papel)}</small></div>
    <div><button id="b-atu">↻</button> <button id="b-sair">Sair</button></div></header>
  <main>${minutos != null && minutos > 15 ? `<div class="alert warn">A loja não envia números há ${minutos >= 120 ? Math.round(minutos / 60) + ' horas' : minutos + ' minutos'} (último envio ${dataBR(atual)} ${horaBR(atual)}). O computador do caixa pode estar desligado ou sem internet.</div>` : ''}
  ${!atual ? '<div class="alert warn">Ainda não chegou nenhum número da loja. Conecte o sistema da loja em Configurações › Painel online.</div>' : ''}
  <div class="tabs">${[['dia', 'Dia'], ['mes', 'Mês'], ['agora', 'Agora']].map(([k, n]) => `<button data-aba="${k}" class="${S.aba === k ? 'on' : ''}">${n}</button>`).join('')}</div>
  ${corpo}
  <p class="small muted" style="text-align:center">${atual ? 'Números enviados pela loja às ' + horaBR(atual) + ' de ' + dataBR(atual) : ''}</p></main>`;
}
function barras(obj, rot = (k) => k) {
  const ent = Object.entries(obj || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); const mx = Math.max(1, ...ent.map(e => e[1]));
  return ent.map(([k, v]) => `<div class="barra"><span>${esc(rot(k))}</span><span class="b"><i style="width:${v / mx * 100}%"></i></span><span class="v">${brl(v)}</span></div>`).join('') || '<p class="muted small">Nada ainda.</p>';
}
function horas(obj) {
  const hs = []; for (let h = 6; h <= 22; h++) hs.push(h);
  const mx = Math.max(1, ...hs.map(h => obj[h] || 0));
  return `<div class="horas">${hs.map(h => `<div title="${brl(obj[h] || 0)}"><i style="height:${(obj[h] || 0) / mx * 90}px"></i>${h}</div>`).join('')}</div>`;
}
function varia(atual, antes) {
  if (!antes) return '';
  const d = (atual - antes) / antes * 100;
  return `<span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${num(Math.abs(d), 0)}%</span>`;
}
function vazio(dia) { return { dia, vendas: 0, total: 0, custo: 0, lucro: 0, ticket: 0, descontos: 0, canceladas: { qtd: 0, total: 0 }, porForma: {}, porHora: {}, produtos: [], operadores: [], caixas: [], perdas: 0, fiadoVendido: 0, fiadoRecebido: 0, entradasPagas: 0, saidasPagas: 0 }; }

async function telaDia(sit) {
  const ant = addDias(S.dia, -7);
  const rows = await api(`/rest/v1/resumos?select=dia,dados,atualizado&dia=in.(${S.dia},${ant})`);
  const r = (rows.find(x => x.dia === S.dia) || {}).dados || vazio(S.dia), a = (rows.find(x => x.dia === ant) || {}).dados;
  const sem = new Date(S.dia + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long' });
  return `<div class="sel"><button id="d-menos">‹</button><input type="date" id="d-dia" value="${S.dia}"><button id="d-mais">›</button></div>
  <div class="kpis">
    <div class="kpi"><div class="l">Vendido</div><div class="v">${brl(r.total)}</div><div class="s">${a ? varia(r.total, a.total) + ' vs. ' + sem + ' passada' : sem}</div></div>
    <div class="kpi"><div class="l">Vendas</div><div class="v">${r.vendas}</div><div class="s">ticket médio ${brl(r.ticket)}</div></div>
    <div class="kpi"><div class="l">Lucro bruto</div><div class="v">${brl(r.lucro)}</div><div class="s">margem ${pct(r.total ? r.lucro / r.total * 100 : 0)}</div></div>
    <div class="kpi"><div class="l">Fiado</div><div class="v">${brl(r.fiadoVendido)}</div><div class="s">recebido ${brl(r.fiadoRecebido)}</div></div>
  </div>
  <div class="duas"><div class="card"><h2>Formas de pagamento</h2>${barras(r.porForma, k => FORMAS[k] || k)}</div>
  <div class="card"><h2>Vendas por hora</h2>${horas(r.porHora)}</div></div>
  <div class="card"><h2>Caixas</h2>${r.caixas.length ? `<table><tr><th>Nº</th><th>Operador</th><th class="n">Vendido</th><th class="n">Sangria</th><th class="n">Diferença</th></tr>
    ${r.caixas.map(c => `<tr><td>${c.numero}</td><td>${esc(c.operador)}<div class="small muted">${horaBR(c.abertura)}${c.fechamento ? ' – ' + horaBR(c.fechamento) : ''}</div></td><td class="n">${brl(c.vendido)}</td><td class="n">${brl(c.sangrias)}</td>
    <td class="n">${c.status === 'aberto' ? '<span class="tag ok">aberto</span>' : `<span class="tag ${Math.abs(c.diferenca) < 0.01 ? 'ok' : 'bad'}">${brl(c.diferenca)}</span>`}</td></tr>`).join('')}</table>` : '<p class="muted small">Nenhum caixa neste dia.</p>'}</div>
  <div class="card"><h2>Produtos mais vendidos</h2>${r.produtos.length ? `<table><tr><th>Produto</th><th class="n">Qtd</th><th class="n">Total</th><th class="n">Margem</th></tr>
    ${r.produtos.slice(0, 15).map(p => `<tr><td>${esc(p.nome)}</td><td class="n">${num(p.qtd)} ${esc(p.un)}</td><td class="n">${brl(p.total)}</td><td class="n">${pct(p.total ? p.lucro / p.total * 100 : 0)}</td></tr>`).join('')}</table>` : '<p class="muted small">Nada vendido.</p>'}</div>
  <div class="duas"><div class="card"><h2>Por operador</h2>${r.operadores.length ? `<table>${r.operadores.map(o => `<tr><td>${esc(o.nome)}</td><td class="n">${o.vendas} vendas</td><td class="n">${brl(o.total)}</td></tr>`).join('')}</table>` : '<p class="muted small">—</p>'}</div>
  <div class="card"><h2>Atenção</h2><table>
    <tr><td>Descontos dados</td><td class="n">${brl(r.descontos)}</td></tr>
    <tr><td>Vendas canceladas</td><td class="n">${r.canceladas.qtd} · ${brl(r.canceladas.total)}</td></tr>
    <tr><td>Perdas de estoque (a custo)</td><td class="n">${brl(r.perdas)}</td></tr>
    <tr><td>Contas pagas no dia</td><td class="n">${brl(r.saidasPagas)}</td></tr>
    <tr><td>Outras entradas recebidas</td><td class="n">${brl(r.entradasPagas)}</td></tr></table></div></div>`;
}
async function telaMes() {
  const ini = S.mes + '-01', fimD = new Date(+S.mes.slice(0, 4), +S.mes.slice(5, 7), 0), fim = diaLocal(fimD);
  const rows = await api(`/rest/v1/resumos?select=dia,dados&dia=gte.${ini}&dia=lte.${fim}&order=dia`);
  const ds = rows.map(x => x.dados);
  const soma = (f) => ds.reduce((s, d) => s + (f(d) || 0), 0);
  const total = soma(d => d.total), lucro = soma(d => d.lucro), vendas = soma(d => d.vendas);
  const formas = {}, prods = {};
  ds.forEach(d => { Object.entries(d.porForma || {}).forEach(([k, v]) => formas[k] = (formas[k] || 0) + v); (d.produtos || []).forEach(p => { const x = prods[p.nome] = prods[p.nome] || { nome: p.nome, un: p.un, qtd: 0, total: 0, lucro: 0 }; x.qtd += p.qtd; x.total += p.total; x.lucro += p.lucro; }); });
  const mx = Math.max(1, ...ds.map(d => d.total));
  const meses = []; for (let i = 0; i < 12; i++) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); meses.push(diaLocal(d).slice(0, 7)); }
  return `<div class="sel"><select id="m-mes">${meses.map(m => `<option value="${m}" ${m === S.mes ? 'selected' : ''}>${new Date(m + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</option>`).join('')}</select></div>
  <div class="kpis">
    <div class="kpi"><div class="l">Vendido no mês</div><div class="v">${brl(total)}</div><div class="s">${ds.filter(d => d.vendas).length} dias com venda</div></div>
    <div class="kpi"><div class="l">Lucro bruto</div><div class="v">${brl(lucro)}</div><div class="s">margem ${pct(total ? lucro / total * 100 : 0)}</div></div>
    <div class="kpi"><div class="l">Vendas</div><div class="v">${vendas}</div><div class="s">ticket ${brl(vendas ? total / vendas : 0)}</div></div>
    <div class="kpi"><div class="l">Perdas · descontos</div><div class="v" style="font-size:1.05rem">${brl(soma(d => d.perdas))}</div><div class="s">descontos ${brl(soma(d => d.descontos))}</div></div>
  </div>
  <div class="card"><h2>Dia a dia</h2>${ds.length ? ds.map(d => `<div class="barra" data-dia="${d.dia}" style="cursor:pointer"><span>${new Date(d.dia + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' })}</span><span class="b"><i style="width:${d.total / mx * 100}%"></i></span><span class="v">${brl(d.total)}</span></div>`).join('') : '<p class="muted small">Sem números neste mês.</p>'}
    <p class="small muted">Toque num dia para ver o detalhe.</p></div>
  <div class="duas"><div class="card"><h2>Formas de pagamento</h2>${barras(formas, k => FORMAS[k] || k)}</div>
  <div class="card"><h2>Produtos que mais faturaram</h2><table>${Object.values(prods).sort((a, b) => b.total - a.total).slice(0, 12).map(p => `<tr><td>${esc(p.nome)}</td><td class="n">${num(p.qtd)} ${esc(p.un)}</td><td class="n">${brl(p.total)}</td></tr>`).join('') || '<tr><td class="muted">—</td></tr>'}</table></div></div>
  <div class="card"><h2>Dinheiro do mês</h2><table>
    <tr><td>Contas pagas</td><td class="n">${brl(soma(d => d.saidasPagas))}</td></tr><tr><td>Outras entradas</td><td class="n">${brl(soma(d => d.entradasPagas))}</td></tr>
    <tr><td>Fiado vendido · recebido</td><td class="n">${brl(soma(d => d.fiadoVendido))} · ${brl(soma(d => d.fiadoRecebido))}</td></tr></table>
    <p class="small muted">Mostra os dias desde que o painel foi ligado na loja.</p></div>`;
}
function telaAgora(sit) {
  const s = (sit && sit.dados) || {};
  const lista = (arr, f, vaz) => (arr && arr.length) ? arr.map(f).join('') : `<p class="muted small">${vaz}</p>`;
  const tagD = (d) => `<span class="tag ${d < 0 ? 'bad' : 'warn'}">${d < 0 ? 'vencido há ' + (-d) + 'd' : d === 0 ? 'hoje' : 'em ' + d + 'd'}</span>`;
  return `<div class="card"><h2>Caixas abertos agora</h2>${lista(s.caixasAbertos, c => `<div style="margin:6px 0">Caixa ${c.numero} · <b>${esc(c.operador)}</b> desde ${horaBR(c.abertura)}<div class="small">${c.vendas} vendas · ${brl(c.vendido)} · dinheiro na gaveta ${brl(c.dinheiroGaveta)}</div></div>`, 'Nenhum caixa aberto.')}</div>
  <div class="duas"><div class="card"><h2>⚠️ Validade</h2>${lista(s.validade, v => `<div style="margin:5px 0">${esc(v.nome)} · ${num(v.qtd)} ${esc(v.un)} · ${tagD(v.dias)}</div>`, 'Nada vencendo.')}</div>
  <div class="card"><h2>📦 Estoque baixo</h2>${lista(s.estoqueBaixo, p => `<div style="margin:5px 0">${esc(p.nome)} · ${num(p.estoque)} de mín. ${num(p.minimo)} ${esc(p.un)}</div>`, 'Estoque em dia.')}<p class="small muted">Valor do estoque (a custo): ${brl(s.estoqueValor)}</p></div></div>
  <div class="duas"><div class="card"><h2>💸 Contas a pagar (7 dias)</h2>${lista(s.contasPagar, c => `<div style="margin:5px 0">${esc(c.descricao)} · <b>${brl(c.valor)}</b> · <span class="tag ${c.dias < 0 ? 'bad' : 'warn'}">${c.dias < 0 ? 'atrasada' : dataBR(c.vencimento)}</span></div>`, 'Nada para pagar.')}</div>
  <div class="card"><h2>A receber (7 dias)</h2>${lista(s.contasReceber, c => `<div style="margin:5px 0">${esc(c.descricao)} · <b>${brl(c.valor)}</b> · ${dataBR(c.vencimento)}</div>`, 'Nada previsto.')}</div></div>
  <div class="card"><h2>Fiado na rua: ${brl(s.fiado && s.fiado.total)}</h2>${lista(s.fiado && s.fiado.clientes, c => `<div style="margin:5px 0">${esc(c.nome)} · <b>${brl(c.saldo)}</b>${c.limite && c.saldo > c.limite ? ' <span class="tag bad">acima do limite</span>' : ''}</div>`, 'Ninguém devendo.')}</div>`;
}

async function desenhar() {
  try {
    const sitRows = await api('/rest/v1/situacao?select=dados,atualizado');
    const sit = sitRows[0];
    const corpo = S.aba === 'dia' ? await telaDia(sit) : S.aba === 'mes' ? await telaMes() : telaAgora(sit);
    $('#app').innerHTML = moldura(corpo, sit);
    ligar();
  } catch (e) {
    if (e.message === 'entrar') return telaLogin();
    if (!$('header')) $('#app').innerHTML = `<div class="login card"><h2>Sem conexão</h2><p>${esc(e.message)}</p><button class="btn" onclick="desenhar()">Tentar de novo</button></div>`;
  }
}
function ligar() {
  document.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { S.aba = b.dataset.aba; desenhar(); });
  $('#b-sair').onclick = sair; $('#b-atu').onclick = desenhar;
  const d = $('#d-dia'); if (d) { d.onchange = () => { S.dia = d.value || hoje(); desenhar(); }; $('#d-menos').onclick = () => { S.dia = addDias(S.dia, -1); desenhar(); }; $('#d-mais').onclick = () => { S.dia = addDias(S.dia, 1); desenhar(); }; }
  const m = $('#m-mes'); if (m) m.onchange = () => { S.mes = m.value; desenhar(); };
  document.querySelectorAll('[data-dia]').forEach(x => x.onclick = () => { S.dia = x.dataset.dia; S.aba = 'dia'; desenhar(); });
}
async function iniciar() {
  if (!CFG().url || !CFG().chave || !sessao()) return telaLogin();
  try {
    const s = await token();
    const eu = await api(`/rest/v1/membros?select=nome,papel&user_id=eq.${s.userId}`);
    if (!eu.length) { localStorage.removeItem('p-sessao'); return telaLogin('Este usuário ainda não tem acesso à loja. Peça ao gestor para liberar (dar_acesso).'); }
    S.eu = eu[0]; await desenhar();
  } catch (e) { if (e.message === 'entrar') telaLogin(); else $('#app').innerHTML = `<div class="login card"><h2>Sem conexão</h2><p>${esc(e.message)}</p><button class="btn" onclick="iniciar()">Tentar de novo</button></div>`; }
}
setInterval(() => { if (S.eu && document.visibilityState === 'visible' && !document.activeElement.matches('input,select')) desenhar(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.eu) desenhar(); });
iniciar();
