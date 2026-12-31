// The code checker build.py runs over the joined-up app.js before it is minified. Only mistakes that break the app:
// a name that is never defined, code that can never run, and a few others like them. Style is not checked.
import {createRequire} from 'node:module';
const g=createRequire(process.env.DS_TOOLS_DIR+'/')('globals');
export default [{
  linterOptions:{reportUnusedDisableDirectives:'off',noInlineConfig:true},
  languageOptions:{ecmaVersion:2023,sourceType:'script',globals:{...g.browser,...g.serviceworker,supabase:'readonly',BOOTFX:'readonly',YT:'readonly',ZXing:'readonly',ZXingBrowser:'readonly'}},
  rules:{'no-undef':'error','no-unreachable':'error','no-dupe-keys':'error','no-dupe-args':'error','no-const-assign':'error','no-func-assign':'error','no-redeclare':['error',{builtinGlobals:false}],'use-isnan':'error','valid-typeof':'error','no-self-assign':'off'},
}];
