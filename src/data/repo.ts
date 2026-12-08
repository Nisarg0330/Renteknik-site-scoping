// The shared data layer (packages/data), wired to this browser's IndexedDB and the platform's file storage.
import { configure } from '@renteknik/data';
import { use } from '../platform';
import { store } from './local';

configure({ store, assets: () => use('assets') });

export * from '@renteknik/data';
