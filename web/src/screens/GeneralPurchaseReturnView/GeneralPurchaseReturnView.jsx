/* eslint-disable */
// GeneralPurchaseReturnView — converted 1:1 from the YarnFlow design (GeneralPurchaseReturnView.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import BillEntry from '@/components/BillEntry/BillEntry';

import CSS from './GeneralPurchaseReturnView.css?raw';

/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  renderVals() { return {}; }
}

/* ----- view ----- */
class GeneralPurchaseReturnViewView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div style={{"height":"100vh","background":"#141414"}}>
        <BillEntry ret="1" kind="genpur" mode="view" />
      </div>
      </>
    );
  }
}

export default function GeneralPurchaseReturnView(props) {
  const theme = useTheme();
  return <GeneralPurchaseReturnViewView {...props} theme={theme} />;
}
