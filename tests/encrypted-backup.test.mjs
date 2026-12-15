import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptBackup,decryptBackup,isEncryptedBackup} from '../src/encrypted-backup.mjs';

test('encrypted backup round trips and rejects bad passphrases or changed bytes',async()=>{
  const input={vault:[{id:'record',artist:'Private Fixture'}],tickets:[{id:'image',data:'original'}]};
  const passphrase='sample backup passphrase';
  const first=new Uint8Array(await (await encryptBackup(input,passphrase)).arrayBuffer());
  const second=new Uint8Array(await (await encryptBackup(input,passphrase)).arrayBuffer());
  assert.equal(isEncryptedBackup(first),true);
  assert.notDeepEqual(first,second);
  assert.doesNotMatch(new TextDecoder().decode(first),/Private Fixture/);
  assert.deepEqual(await decryptBackup(first,passphrase),input);
  await assert.rejects(decryptBackup(first,'wrong passphrase'),/Could not unlock/);
  first[first.length-1]^=1;
  await assert.rejects(decryptBackup(first,passphrase),/Could not unlock/);
});
