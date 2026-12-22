import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import mongoose from 'mongoose';

const baseUri = process.env.TEST_MONGO_URI;
const origin = 'http://localhost:5173';
async function freePort() {
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}
function openStream(base, cookie) {
  const controller = new AbortController();
  const queue = [];
  const pump = (async () => {
    const response = await fetch(base + '/events', { headers:{ Cookie: cookie }, signal: controller.signal });
    assert.equal(response.status,200);
    const reader = response.body.getReader(), decoder = new TextDecoder(); let buffered = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream:true });
        let end;
        while ((end = buffered.indexOf('\n\n')) !== -1) {
          const frame = buffered.slice(0,end); buffered = buffered.slice(end+2);
          const event = frame.match(/^event: (.*)$/m)?.[1];
          const data = frame.match(/^data: (.*)$/m)?.[1];
          if (event) queue.push({ event, data: JSON.parse(data || '{}') });
        }
      }
    } finally { await reader.cancel().catch(()=>{}); }
  })().catch(error => { if (!controller.signal.aborted) queue.push({ error }); });
  async function waitFor(event, type) {
    const limit = Date.now()+5000;
    while(Date.now()<limit) {
      if(queue.some(x=>x.error)) throw queue.find(x=>x.error).error;
      const i=queue.findIndex(x=>x.event===event && (!type || x.data.type===type));
      if(i>=0) return queue.splice(i,1)[0];
      await delay(30);
    }
    throw new Error('Missing SSE event '+event+' '+type);
  }
  return { queue, waitFor, close: async()=> { controller.abort(); await pump; } };
}

test('MongoDB-backed API: role boundaries, verification, live tracking, reviews and v1 regressions', { skip: !baseUri, timeout: 60000 }, async t => {
  const dbName='electrofix_test_'+randomUUID().replaceAll('-','');
  const uri=new URL(baseUri); uri.pathname='/'+dbName; uri.searchParams.set('serverSelectionTimeoutMS','5000');
  const port=await freePort();
  const env={...process.env,MONGO_URI:uri.toString(),PORT:String(port),JWT_SECRET:'integration-test-secret-'+randomUUID(),APP_ORIGIN:origin,COOKIE_SECURE:'false',FIREBASE_PROJECT_ID:'',RAZORPAY_KEY_ID:'',RAZORPAY_KEY_SECRET:'',ADMIN_EMAIL:'admin@example.test',ADMIN_PASSWORD:'Test-only-admin-pass'};
  const base='http://127.0.0.1:'+port+'/api';
  const streams=[];
  let server;
  try {
    execFileSync(process.execPath,['scripts/seed-admin.js'],{env,stdio:'pipe',timeout:20000});
    server=spawn(process.execPath,['src/index.js'],{env,stdio:['ignore','pipe','pipe']});
    let logs=''; server.stdout.on('data',d=>logs+=d); server.stderr.on('data',d=>logs+=d);
    for(let i=0;i<100;i++){ try { if((await fetch(base+'/health')).ok) break; } catch {} await delay(100); }
    assert.equal((await fetch(base+'/health').catch(()=>({status:0}))).status,200,logs);
    async function request(path, { method='GET', cookie, body, status=200, customOrigin=origin }={}) {
      const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Origin:customOrigin,...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
      const json=await response.json();
      assert.equal(response.status,status,path+': '+JSON.stringify(json));
      return { data:json,cookie:response.headers.get('set-cookie')?.split(';')[0] };
    }
    const register=async(name,role='customer')=>(await request('/auth/register',{method:'POST',body:{name,email:name.toLowerCase()+'@example.test',password:'Test-only-password',role}})).cookie;
    const admin=(await request('/auth/login',{method:'POST',body:{email:env.ADMIN_EMAIL,password:env.ADMIN_PASSWORD}})).cookie;
    await request('/auth/register',{method:'POST',body:{name:'Malicious',email:'bad@example.test',password:'Test-only-password',role:'admin'},status:400});
    const customer=await register('Customer'), other=await register('Other'), pro=await register('Provider','electrician'), otherPro=await register('ProviderTwo','electrician');
    assert.equal((await request('/auth/me',{cookie:pro})).data.role,'electrician');
    await request('/admin/electricians',{cookie:customer,status:403});
    await request('/bookings',{method:'POST',cookie:customer,body:{},customOrigin:'http://bad.example',status:403});
    const details={name:'Demo Electricals',area:'Demo area',specialty:'Lighting',experienceYears:5,feePaise:49900,credentialReference:'DEMO-CERT-001'};
    const application=(await request('/electrician/profile',{method:'PUT',cookie:pro,body:{...details,verificationStatus:'Verified'}})).data;
    assert.equal(application.verificationStatus,'Pending');
    assert.deepEqual((await request('/electricians')).data,[]);
    const bookBody={electricianId:application._id,date:'2099-12-31',address:'Fictional address for integration test',feePaise:1};
    await request('/bookings',{method:'POST',cookie:customer,body:bookBody,status:400});
    await request('/admin/electricians/'+application._id+'/decision',{method:'PATCH',cookie:pro,body:{decision:'Verified',expectedUpdatedAt:application.updatedAt},status:403});
    await request('/admin/electricians/'+application._id+'/decision',{method:'PATCH',cookie:admin,body:{decision:'Rejected',reason:'Provide a fictional reference',expectedUpdatedAt:application.updatedAt}});
    const resubmit=(await request('/electrician/profile',{method:'PUT',cookie:pro,body:{...details,credentialReference:'DEMO-CERT-002'}})).data;
    await request('/admin/electricians/'+application._id+'/decision',{method:'PATCH',cookie:admin,body:{decision:'Verified',expectedUpdatedAt:application.updatedAt},status:409});
    await request('/admin/electricians/'+application._id+'/decision',{method:'PATCH',cookie:admin,body:{decision:'Verified',expectedUpdatedAt:resubmit.updatedAt}});
    const directory=(await request('/electricians')).data;
    assert.equal(directory.length,1); assert.equal(directory[0].verificationStatus,'Verified'); assert.equal(directory[0].credentialReference,undefined); assert.equal(directory[0].userId,undefined);
    await request('/electrician/profile',{method:'PUT',cookie:pro,body:details,status:409});
    const cs=openStream(base,customer), ps=openStream(base,pro), os=openStream(base,other); streams.push(cs,ps,os);
    await Promise.all(streams.map(s=>s.waitFor('ready')));
    const booking=(await request('/bookings',{method:'POST',cookie:customer,body:bookBody,status:201})).data;
    assert.equal(booking.feePaise,49900); assert.equal(booking.status,'Requested'); assert.equal(booking.history.length,1);
    await Promise.all([cs.waitFor('update','booking'),ps.waitFor('update','booking')]); await delay(150);
    assert.equal(os.queue.some(x=>x.data?.type==='booking'),false,'unrelated customer got booking event');
    assert.deepEqual((await request('/bookings',{cookie:other})).data,[]);
    const path='/bookings/'+booking._id;
    await request(path+'/review',{method:'POST',cookie:customer,body:{rating:5,comment:'Great'},status:404});
    await request(path+'/status',{method:'PATCH',cookie:otherPro,body:{status:'Accepted'},status:404});
    await request(path+'/status',{method:'PATCH',cookie:customer,body:{status:'Accepted'},status:403});
    await request(path+'/status',{method:'PATCH',cookie:pro,body:{status:'Completed'},status:409});
    for(const status of ['Accepted','On the way','In progress','Completed']){
      const updated=(await request(path+'/status',{method:'PATCH',cookie:pro,body:{status}})).data;
      assert.equal(updated.status,status);
      await cs.waitFor('update','booking');
      await ps.waitFor('update','booking');
    }
    const done=(await request('/bookings',{cookie:customer})).data[0];
    assert.deepEqual(done.history.map(x=>x.status),['Requested','Accepted','On the way','In progress','Completed']);
    await request(path+'/cancel',{method:'PATCH',cookie:customer,body:{},status:409});
    await request(path+'/review',{method:'POST',cookie:other,body:{rating:5,comment:'Great'},status:404});
    await request(path+'/review',{method:'POST',cookie:customer,body:{rating:6,comment:'Great'},status:400});
    await request(path+'/review',{method:'POST',cookie:customer,body:{rating:5,comment:'Great demo service'},status:201});
    await request(path+'/review',{method:'POST',cookie:customer,body:{rating:4,comment:'Duplicate review'},status:409});
    const reviewed=(await request('/bookings',{cookie:customer})).data[0]; assert.equal(reviewed.reviewed,true);
    const rated=(await request('/electricians')).data[0]; assert.equal(rated.rating,5); assert.equal(rated.reviewCount,1);
    const reviews=(await request('/electricians/'+application._id+'/reviews')).data; assert.equal(reviews.length,1); assert.equal(reviews[0].userId,undefined);
    const cancelled=(await request('/bookings',{method:'POST',cookie:customer,body:bookBody,status:201})).data;
    await request('/bookings/'+cancelled._id+'/cancel',{method:'PATCH',cookie:customer,body:{}});
    await request('/bookings/'+cancelled._id+'/status',{method:'PATCH',cookie:pro,body:{status:'Accepted'},status:409});
    const fault=(await request('/faults',{method:'POST',cookie:customer,body:{category:'Lighting',description:'Sample lighting problem',address:'Fictional address'},status:201})).data;
    assert.equal(fault.status,'Reported');
    await request('/faults/'+fault._id+'/cancel',{method:'PATCH',cookie:customer,body:{}});
    const order=(await request('/orders',{method:'POST',cookie:customer,body:{items:[{productId:'p-01',quantity:2,unitPricePaise:1}],address:'Fictional address',mode:'demo'},status:201})).data.order;
    assert.equal(order.amountPaise,29800); assert.equal(order.status,'Demo (unpaid)');
    assert.deepEqual((await request('/orders',{cookie:other})).data,[]);
    await request('/auth/logout',{method:'POST',cookie:customer,body:{}});
  } finally {
    await Promise.all(streams.map(s=>s.close()));
    if(server && server.exitCode === null && server.signalCode === null){ const closed=new Promise(r=>server.once('close',r)); server.kill(); await closed; }
    const connection=mongoose.createConnection(uri.toString());
    try { await connection.asPromise(); await connection.dropDatabase(); }
    catch (error) { console.warn('Could not clean up temporary test database:', dbName, error.message); }
    finally { await connection.close(); }
  }
});
