import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ToolArtwork,{toolArtwork} from '../components/ToolArtwork';
import {prioritizedFeatures} from './destinations';
describe('homepage tool illustrations',()=>{
  test('each existing destination has one distinct static scene and no external assets',()=>{
    const routes=prioritizedFeatures.map(f=>f.href);
    expect(routes).toHaveLength(19);
    expect(Object.keys(toolArtwork).sort()).toEqual([...routes].sort());
    expect(new Set(Object.values(toolArtwork).map(art=>art[3])).size).toBe(19);
    for(const route of routes){
      const output=renderToStaticMarkup(createElement(ToolArtwork,{href:route}));
      expect(output).toContain('data-tool-art="'+route+'"');
      expect(output).toContain('<svg');
      expect(output).toContain('aria-hidden="true"');
      expect(output).not.toMatch(/<image|<script|src=|<animate|https?:\/\//);
    }
    expect(renderToStaticMarkup(createElement(ToolArtwork,{href:'/unknown'}))).toBe('');
  });
});
