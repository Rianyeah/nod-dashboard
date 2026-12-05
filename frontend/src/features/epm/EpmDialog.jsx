import {useLayoutEffect,useRef} from 'react';

export default function EpmDialog({onClose,returnFocusRef,...props}) {
  const ref=useRef(null);
  useLayoutEffect(()=>{
    const dialog=ref.current;
    const returnFocus=returnFocusRef?.current;
    dialog.showModal();
    return ()=>{
      dialog.close();
      returnFocus?.focus({preventScroll:true});
    };
  },[returnFocusRef]);

  return <dialog {...props} ref={ref} onCancel={event=>{
    if(event.target!==event.currentTarget) return;
    event.preventDefault();
    onClose();
  }}/>;
}
