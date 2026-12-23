import {youtubeId} from '../lib/practiceResources';
import VideoThumbnail from './VideoThumbnail';
import thumb from './VideoThumbnail.module.css';
import {videoSource} from '../lib/communityVideo';
import css from './CommunityVideo.module.css';
export default function CommunityVideo({url,title,active,onToggle}:{url?:string|null;title:string;active:boolean;onToggle:()=>void}){
  const source=videoSource(url);
  if(!source)return <div className={css.empty}><span>No playable video attached</span></div>;
  const id=youtubeId(source.link);
  return <div className={css.wrapper}>
    <div className={css.media}>
      {active&&source.embed?<iframe title={title+' video'} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture" allowFullScreen src={source.embed}/>:id?<button className={thumb.feature} onClick={onToggle} aria-label={'Play '+title}><VideoThumbnail id={id}/><span className={thumb.label}>▶ Play video here</span></button>:<div className={css.preview}>
        <span className={css.clapper} aria-hidden="true">▷</span><strong>{source.provider} tutorial</strong>
        {source.embed?<button type="button" onClick={onToggle} aria-label={'Play '+title}>Play video here</button>:<a href={source.link} target="_blank" rel="noopener noreferrer">Open video source ↗</a>}
      </div>}
    </div>
    <div className={css.actions}>{active&&source.embed&&<button onClick={onToggle}>Close player</button>}<a href={source.link} target="_blank" rel="noopener noreferrer">Open original ↗</a>{source.embed&&<small>Video player loads on request.</small>}</div>
  </div>;
}
