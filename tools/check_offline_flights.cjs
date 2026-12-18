// node tools/check_offline_flights.cjs --file=PLAYER.html --profile=PATH --output=PATH [world ...]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.AERIE_PLAYWRIGHT || 'playwright');
const regions = require('./landscape-sources.json');
const landscapeReviewAssets = require('./landscape-review-assets.cjs');
const args = process.argv.slice(2);
const launches = {winnipesaukee:'mount-major', yellowstone:'faithful', dixville:'dawn', labrador:'rainbow'};

function option(name) {
  const prefix = '--' + name + '=';
  const value = args.find(item => item.startsWith(prefix))?.slice(prefix.length);
  if (!value) throw Error('Supply ' + prefix + 'PATH');
  return path.resolve(value);
}

async function check(context, player, world, output) {
  const page = await context.newPage();
  const flight = {world, external:[], errors:[], warnings:[], requestsFailed:[]};
  try {
    await page.addInitScript(() => localStorage.removeItem('aerie:resume'));
    await page.route(/^https?:/, route => {
      flight.external.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
    page.on('pageerror', error => flight.errors.push(error.message));
    page.on('requestfailed', request => {
      const url = new URL(request.url());
      flight.requestsFailed.push([url.protocol, url.pathname.split('/').pop(), request.failure()?.errorText]);
    });
    page.on('console', message => {
      const value = message.text();
      if (message.type() === 'error') flight.errors.push(value);
      if (message.type() === 'warning' && /original land|original forest|native ground|native slope lighting|wider departure photography|wider regional photography|previous departure crown survey|original sandstone registration|previous terrain relief|previous native forest|previous tree shapes|previous rock geometry|previous exposed rock surface|at this approach|regional elevation|default|unavailable|failed|error/i.test(value) && !value.includes('WebGLProgram: Program Info Log')) flight.warnings.push(value);
    });
    const url = pathToFileURL(player);
    url.hash = new URLSearchParams({world, launch: launches[world] || 'lake'}).toString();
    await page.goto(url.href, {waitUntil:'domcontentloaded', timeout:200000});
    const embedded = await page.evaluate(() => Array.from(document.querySelectorAll('script[id^="offline:"]'), el => el.id.slice(8)));
    const packaged = new Set(embedded);
    const depthRenderer = packaged.has('stand-depth.js');
    const layeredWoodland = packaged.has('woodland.js');
    await page.locator('#fly').click();
    await page.waitForFunction(() => window.aerieDiag?.() || window.aerieLaunchFailure, null, {timeout:200000});
    const start = await page.evaluate(() => window.aerieDiag?.()?.t || 0);
    await page.waitForFunction(start => {
      const state = window.aerieDiag?.();
      return window.aerieLaunchFailure || (state && state.t >= start + 3 && state.fps > 0);
    }, start, {timeout:160000});
    const version=await page.locator('meta[name=application-version]').getAttribute('content');
    const assets = ['landscape/' + world + '.webp', 'landscape/' + world + '-forest.webp'];
    if(layeredWoodland)assets.push('flight-objects/woodland-colour.webp','flight-objects/woodland-normals.webp');
    else assets.push('landscape/crowns.webp');
    if(layeredWoodland||['0.41.0','0.41.1','0.42.0','0.42.1','0.42.2'].includes(version)){
      const ids=['canyon','crater','yellowstone','yosemite'].includes(world)?['namaqualand_cliff_02','namaqualand_boulder_02']:['coastal_cliff_02','boulder_01'];
      const models=['forest-forms.bin','branch-sprays.webp',(world==='canyon'?'sandstone_cracks':'rock_boulder_cracked')+'.webp'];
      for(const id of ids)for(const suffix of ['.bin','.webp','-normal.webp'])models.push(id+suffix);
      assets.push(...models.filter(name=>!layeredWoodland||!['forest-forms.bin','branch-sprays.webp'].includes(name)).map(name=>'flight-objects/'+name));
    }
    if(depthRenderer)assets.push(...landscapeReviewAssets(world,false));
    if(depthRenderer||['0.42.0','0.42.1','0.42.2'].includes(version)){
      assets.push('ground/windows.json','ground/departure-windows.json','ground/'+world+'-height.png','ground/'+world+'-light.webp','ground/ground-materials.webp');
      if(world!=='lofoten')assets.push('ground/'+world+'-departure.webp');
      if(world!=='canyon')assets.push('ground/'+world+'-crowns.png');
      if(world==='canyon')assets.push('ground/canyon-overlook.webp');
      if(world==='moosehead')assets.push('ground/kineo-wall.webp');
    }
    if (regions[world].approach) assets.push('landscape/' + world + '-approach.webp');
    if (regions[world].ridgeGrid) assets.push('landscape/' + world + '-ridges.bin');
    for(const name of assets)assert.ok(packaged.has(name),'Missing from the standalone player: '+name);
    Object.assign(flight, await page.evaluate(assets => ({
      version: document.querySelector('meta[name=application-version]').content,
      mode: document.getElementById('app').dataset.mode,
      networkOnline: navigator.onLine,
      region: document.getElementById('worldPicker').value,
      diag: window.aerieDiag?.(),
      unconsumed: assets.filter(name => document.getElementById('offline:' + name)),
      launchError: window.aerieLaunchFailure
    }), assets));
    assert.equal(flight.mode, 'flight');
    assert.equal(flight.networkOnline, false);
    assert.equal(flight.region, world);
    assert.ok(flight.diag?.fps > 0 && !flight.diag.lost && !flight.launchError);
    for (const key of ['errors', 'warnings', 'external', 'requestsFailed', 'unconsumed']) assert.deepEqual(flight[key], [], key);
    console.log(world, flight.version, flight.diag.fps + ' fps');
  } catch (error) {
    flight.failure = error.message;
    console.error(world, error.message);
  } finally {
    fs.writeFileSync(path.join(output, 'offline-world-' + world + '.json'), JSON.stringify(flight, null, 2));
    await page.close();
  }
  return !flight.failure;
}

async function main() {
  const player = option('file'), output = option('output'), profile = option('profile');
  if (!fs.statSync(player).isFile()) throw Error('Standalone player is missing');
  const requested = args.filter(value => !value.startsWith('--'));
  const worlds = requested.length ? requested : Object.keys(regions);
  for (const world of worlds) assert.ok(Object.hasOwn(regions, world), 'Unknown world: ' + world);
  fs.mkdirSync(output, {recursive:true});
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.AERIE_CHROME, headless:true, viewport:{width:960, height:540},
    ignoreDefaultArgs:['--disable-gpu'], args:['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio']
  });
  const failures = [];
  try {
    await context.setOffline(true);
    for (const world of worlds) if (!await check(context, player, world, output)) failures.push(world);
  } finally {await context.close();}
  if (failures.length) throw Error('Failed flights: ' + failures.join(', '));
}

main().catch(error => {console.error(error); process.exitCode = 1;});
