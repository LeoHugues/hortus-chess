import { Application } from '@hotwired/stimulus';
import { loadControllers } from '@symfony/stimulus-bundle';
import { eagerControllers, isApplicationDebug, lazyControllers } from '@symfony/stimulus-bundle/controllers';
import { fetchTheRest, sturdy } from './chess/ui/modules.ts';

const app = Application.start();
app.debug = isApplicationDebug;
// The controllers of the boards are loaded by the pages that have one, and insist when the network fails.
loadControllers(app, eagerControllers, sturdy(lazyControllers));
fetchTheRest();
