// Import this module only in a client-side dynamic editor chunk.
import Editor, { loader } from '@monaco-editor/react';

loader.config({ paths: { vs: '/vendor/monaco/vs' } });
export default Editor;
