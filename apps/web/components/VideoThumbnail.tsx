import {useState} from 'react';
import {videoThumbnail} from '../lib/practiceResources';
import css from './VideoThumbnail.module.css';

export default function VideoThumbnail({id,src,compact=false}:{id:string;src?:string;compact?:boolean}){
  const url=videoThumbnail(id,src);
  const [failed,setFailed]=useState<string>();
  return <span className={compact?css.compact:css.frame} aria-hidden="true">
    {url&&failed!==url?<img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(url)} width={480} height={270}/>:<span className={css.fallback}><span>▷</span>{!compact&&<small>Video preview unavailable</small>}</span>}
    <span className={css.badge}>▶</span>
  </span>;
}
