// One private object per environment. The blob ETag is the write lock across instances.
import { initialState, change, QueueError } from '../public/queue.js';

export function cloudStore(path, sdk = () => import('@vercel/blob')) {
  // Short read coalescing for multiple open tabs. Writes always read from origin.
  let cache, pending;
  async function read() {
    const { get } = await sdk();
    const object = await get(path, { access:'private', useCache:false });
    if (!object) return { state:initialState(), etag:null };
    if (!object.blob.etag) throw new Error('Expected an ETag from storage.');
    return {state:await new Response(object.stream).json(), etag:object.blob.etag};
  }

  async function current() {
    if (cache && cache.until > Date.now()) return cache.state;
    pending ??= read().then(({state}) => {
      if (!cache || state.revision >= cache.state.revision) {
        cache = {state, until:Date.now() + 3000};
      }
      return cache.state;
    }).finally(() => { pending = null; });
    return pending;
  }

  async function execute(action, actor) {
    const { put, BlobPreconditionFailedError } = await sdk();
    for (let attempt = 0; attempt < 5; attempt++) {
      const {state, etag} = await read();
      cache = {state, until:0};
      const next = change(state, action, actor);
      if (state === next) return state;
      try {
        await put(path, JSON.stringify(next), {
          access:'private', contentType:'application/json', addRandomSuffix:false,
          ...(etag ? {allowOverwrite:true, ifMatch:etag} : {allowOverwrite:false})
        });
        cache = {state:next, until:Date.now()+3000};
        return next;
      } catch (error) {
        // A simultaneous first write may fail as "already exists" instead of 412.
        if (!(error instanceof BlobPreconditionFailedError) &&
            (etag || !/already exists|allowoverwrite/i.test(error.message))) throw error;
        await new Promise(done => setTimeout(done, 30 + Math.random() * 80));
      }
    }
    throw new QueueError('The queue is busy. Please try again.', 409);
  }
  return {current, execute};
}
