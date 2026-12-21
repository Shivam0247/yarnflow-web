/* eslint-disable */
// GeneralPurchaseReturnList — converted 1:1 from the YarnFlow design (GeneralPurchaseReturnList.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import VoucherList from '@/components/VoucherList/VoucherList';

import CSS from './GeneralPurchaseReturnList.css?raw';

/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  renderVals() { return {}; }
}

/* ----- view ----- */
class GeneralPurchaseReturnListView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div style={{"height":"100vh","background":"#141414"}}>
        <VoucherList kind="gpr" />
      </div>
      </>
    );
  }
}

export default function GeneralPurchaseReturnList(props) {
  const theme = useTheme();
  return <GeneralPurchaseReturnListView {...props} theme={theme} />;
}
