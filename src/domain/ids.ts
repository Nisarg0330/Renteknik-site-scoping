import { monotonicFactory } from 'ulid';

/** Client-generated, time-sortable ids so records can be created offline. */
export const newId = monotonicFactory();
