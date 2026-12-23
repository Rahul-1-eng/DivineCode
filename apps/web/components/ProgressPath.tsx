import Link from 'next/link';
import Icon from './Icon';
import styles from './ProgressPath.module.css';

const steps=[
  {name:'Practice',detail:'Build your daily plan',href:'/training',icon:'code'},
  {name:'Compete',detail:'Test your thinking',href:'/contests',icon:'trophy'},
  {name:'Prove',detail:'Review your skills',href:'/resume',icon:'check'}
] as const;

/** Links to existing features, never an invented progress score. */
export default function ProgressPath({member}:{member:boolean}){
  return <section className={styles.path} aria-label="Your DivineCode journey">
    <div className={styles.caption}><span>THE ASCENT</span><span>Practice · Compete · Prove</span></div>
    <div className={styles.steps}>
      {steps.map((step,i)=><Link prefetch={false} key={step.name}
        href={i===2&&member?'/training#skill-passport':step.href} className={styles.step}>
        <span className={styles.symbol} aria-hidden="true"><Icon name={step.icon} size={19}/></span>
        <span className={styles.copy}><strong>{step.name}</strong><small>{i===2&&member?'View skill evidence':step.detail}</small></span>
        <span className={styles.arrow} aria-hidden="true">↗</span>
      </Link>)}
    </div>
  </section>;
}
