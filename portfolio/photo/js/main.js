/**
 * main.js
 * http://www.codrops.com
 *
 * Licensed under the MIT license.
 * http://www.opensource.org/licenses/mit-license.php
 * 
 * Copyright 2015, Codrops
 * http://www.codrops.com
 */
;(function(window) {
	'use strict';

	var support = { transitions: Modernizr.csstransitions },
		// transition end event name
		transEndEventNames = { 'WebkitTransition': 'webkitTransitionEnd', 'MozTransition': 'transitionend', 'OTransition': 'oTransitionEnd', 'msTransition': 'MSTransitionEnd', 'transition': 'transitionend' },
		transEndEventName = transEndEventNames[ Modernizr.prefixed( 'transition' ) ],
		onEndTransition = function( el, callback ) {
			if (!support.transitions) return callback();
			// A cancelled or zero-distance transition may never emit transitionend.
			var timer = setTimeout(finish, 750);
			function finish(ev) {
				if (ev && ev.target !== el) return;
				clearTimeout(timer);
				el.removeEventListener(transEndEventName, finish);
				callback();
			}
			el.addEventListener(transEndEventName, finish);
		};

	/**
	 * some helper functions
	 */
	
	function throttle(fn, delay) {
		var allowSample = true;

		return function(e) {
			if (allowSample) {
				allowSample = false;
				setTimeout(function() { allowSample = true; }, delay);
				fn(e);
			}
		};
	}

	function nextSibling(el) {
		var nextSibling = el.nextSibling;
		while(nextSibling && nextSibling.nodeType != 1) {
			nextSibling = nextSibling.nextSibling
		}
		return nextSibling;
	}

	function extend( a, b ) {
		for( var key in b ) { 
			if( b.hasOwnProperty( key ) ) {
				a[key] = b[key];
			}
		}
		return a;
	}

	/**
	 * GridFx obj
	 */
	function GridFx(el, options) {
		this.gridEl = el;
		this.options = extend( {}, this.options );
		extend( this.options, options );
		
		this.items = [].slice.call(this.gridEl.querySelectorAll('.grid__item'));
		this.previewEl = nextSibling(this.gridEl);
		this.isExpanded = false;
		this.isAnimating = false;
		this.closeCtrl = this.previewEl.querySelector('button.action--close');
		this.previewDescriptionEl = this.previewEl.querySelector('.description--preview');

		this._init();
	}

	/**
	 * options
	 */
	GridFx.prototype.options = {
		pagemargin : 0,
		// x and y can have values from 0 to 1 (percentage). If negative then it means the alignment is left and/or top rather than right and/or bottom
		// so, as an example, if we want our large image to be positioned vertically on 25% of the screen and centered horizontally the values would be x:1,y:-0.25
		imgPosition : { x : 1, y : 1 },
		onInit : function(instance) { return false; },
		onResize : function(instance) { return false; },
		onOpenItem : function(instance, item) { return false; },
		onCloseItem : function(instance, item) { return false; },
		onExpand : function() { return false; }
	}

	GridFx.prototype._init = function() {
		// callback
		this.options.onInit(this);

		var self = this;
		// init masonry after all images are loaded
		imagesLoaded( this.gridEl, function() {
			// initialize masonry
			new Masonry(self.gridEl, {
				itemSelector: '.grid__item',
				isFitWidth : true
			});
			// show grid after all images (thumbs) are loaded
			classie.add(self.gridEl, 'grid--loaded');
			// init/bind events
			self._initEvents();
			self._syncPreview();
		});
	};

	/**
	 * initialize/bind events
	 */
	GridFx.prototype._initEvents = function () {
		var self = this;

		this.closeCtrl.disabled = true;
		this.photos = this.items.map(function(item) {
			var id = item.querySelector('a').getAttribute('href');
			item.addEventListener('click', function(ev) {
				if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
				ev.preventDefault();
				if (self.isExpanded) return;
				window.history.pushState(Object.assign({}, window.history.state, {photo: id}), '');
				self._syncPreview();
			});
			return id;
		});

		function dismiss() {
			if (!self.isExpanded || self.backPending) return;
			self.backPending = true;
			window.history.back();
		}

		this.closeCtrl.addEventListener('click', dismiss);
		document.addEventListener('keydown', function(ev) {
			if (ev.key !== 'Escape' || ev.defaultPrevented || !self.isExpanded) return;
			ev.preventDefault();
			dismiss();
		});
		window.addEventListener('popstate', function() {
			self._syncPreview();
		});

		window.addEventListener('resize', throttle(function(ev) {
			// callback
			self.options.onResize(self);
		}, 10));
	}

	// Traversing history never creates a new entry. The same state also works on reload.
	GridFx.prototype._syncPreview = function() {
		this.backPending = false;
		var state = window.history.state,
			index = this.photos.indexOf(state && state.photo);
		if (this.isExpanded && this.current === index) return;
		if (this.isExpanded) this._closeItem();
		if (index !== -1) this._openItem(this.items[index]);
	};

	GridFx.prototype._openItem = function(item) {
		// Forward or a new selection may interrupt the previous closing animation.
		if (this.originalImg) this._resetPreview();
		this.previousOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		this.closeCtrl.disabled = false;
		this.closeCtrl.focus({preventScroll: true});
		this.gridEl.inert = true;
		this.isAnimating = true;
		this.isExpanded = true;

		// item's image
		var gridImg = item.querySelector('img'),
			gridImgOffset = gridImg.getBoundingClientRect();

		// index of current item
		this.current = this.items.indexOf(item);

		// set the src of the original image element (large image)
		this._setOriginal(item.querySelector('a').getAttribute('href'));
		
		// callback
		this.options.onOpenItem(this, item);

		// set the clone image
		this._setClone(gridImg.src, {
			width : gridImg.offsetWidth,
			height : gridImg.offsetHeight,
			left : gridImgOffset.left,
			top : gridImgOffset.top
		});

		// hide original grid item
		classie.add(item, 'grid__item--current');

		// calculate the transform value for the clone to animate to the full image view
		var win = this._getWinSize(),
			originalSizeArr = item.getAttribute('data-size').split('x'),
			originalSize = {width: originalSizeArr[0], height: originalSizeArr[1]},
			dx = ((this.options.imgPosition.x > 0 ? 1-Math.abs(this.options.imgPosition.x) : Math.abs(this.options.imgPosition.x)) * win.width + this.options.imgPosition.x * win.width/2) - gridImgOffset.left - 0.5 * gridImg.offsetWidth,
			dy = ((this.options.imgPosition.y > 0 ? 1-Math.abs(this.options.imgPosition.y) : Math.abs(this.options.imgPosition.y)) * win.height + this.options.imgPosition.y * win.height/2) - gridImgOffset.top - 0.5 * gridImg.offsetHeight,
			z = Math.min( Math.min(win.width*Math.abs(this.options.imgPosition.x) - this.options.pagemargin, originalSize.width - this.options.pagemargin)/gridImg.offsetWidth, Math.min(win.height*Math.abs(this.options.imgPosition.y) - this.options.pagemargin, originalSize.height - this.options.pagemargin)/gridImg.offsetHeight );

		// Start the new clone at the thumbnail before transitioning to full size.
		this.cloneImg.getBoundingClientRect();
		this.cloneImg.style.WebkitTransform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale3d(' + z + ', ' + z + ', 1)';
		this.cloneImg.style.transform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale3d(' + z + ', ' + z + ', 1)';

		// add the description if any
		var descriptionEl = item.querySelector('.description');
		if( descriptionEl ) {
			this.previewDescriptionEl.innerHTML = descriptionEl.innerHTML;
		}

		classie.add(this.previewEl, 'preview--open');
		this.options.onExpand();

		// Each preview has its own image nodes. Ignore late loads after Back/Forward.
		var self = this, original = this.originalImg;
		onEndTransition(this.cloneImg, function() {
			if (original !== self.originalImg) return;
			imagesLoaded(original, function() {
				if (original !== self.originalImg) return;
				classie.add(self.previewEl, 'preview--image-loaded');
				original.style.opacity = 1;
				onEndTransition(original, function() {
					if (original !== self.originalImg) return;
					self.cloneImg.style.opacity = 0;
					self.isAnimating = false;
				});
			});
		});
	};

	GridFx.prototype._setOriginal = function(src) {
		var img = this.originalImg = document.createElement('img');
		img.className = 'original';
		img.style.opacity = 0;
		img.style.maxWidth = 'calc(' + parseInt(Math.abs(this.options.imgPosition.x)*100) + 'vw - ' + this.options.pagemargin + 'px)';
		img.style.maxHeight = 'calc(' + parseInt(Math.abs(this.options.imgPosition.y)*100) + 'vh - ' + this.options.pagemargin + 'px)';
		img.alt = this.items[this.current].querySelector('img').alt;
		img.src = src;
		this.previewEl.appendChild(img);
	};

	GridFx.prototype._setClone = function(src, settings) {
		var img = this.cloneImg = document.createElement('img');
		img.className = 'clone';
		img.alt = '';
		img.style.width = settings.width + 'px';
		img.style.height = settings.height + 'px';
		img.style.top = settings.top + 'px';
		img.style.left = settings.left + 'px';
		img.src = src;
		this.previewEl.appendChild(img);
	};

	GridFx.prototype._resetPreview = function() {
		this.previewDescriptionEl.innerHTML = '';
		classie.remove(this.items[this.current], 'grid__item--current');
		this.originalImg.remove();
		this.cloneImg.remove();
		this.originalImg = this.cloneImg = null;
		this.isAnimating = false;
	};

	/**
	 * closes the original/large image view
	 */
	GridFx.prototype._closeItem = function() {
		this.isExpanded = false;
		document.documentElement.style.overflow = this.previousOverflow;
		this.closeCtrl.disabled = true;
		this.gridEl.inert = false;
		this.items[this.current].querySelector('a').focus({preventScroll: true});

		// the grid item's image and its offset
		var gridItem = this.items[this.current],
			gridImg = gridItem.querySelector('img'),
			gridImgOffset = gridImg.getBoundingClientRect(),
			self = this;

		classie.remove(this.previewEl, 'preview--open');
		classie.remove(this.previewEl, 'preview--image-loaded');
		
		// callback
		this.options.onCloseItem(this, gridItem);

		// A partially loaded or opening photo can be dismissed immediately.
		if (this.isAnimating || !this.originalImg.offsetWidth) {
			this._resetPreview();
			return;
		}
		this.isAnimating = true;

		// large image will animate back to the position of its grid's item
		classie.add(this.originalImg, 'animate');

		// set the transform to the original/large image
		var win = this._getWinSize(),
			dx = gridImgOffset.left + gridImg.offsetWidth/2 - ((this.options.imgPosition.x > 0 ? 1-Math.abs(this.options.imgPosition.x) : Math.abs(this.options.imgPosition.x)) * win.width + this.options.imgPosition.x * win.width/2),
			dy = gridImgOffset.top + gridImg.offsetHeight/2 - ((this.options.imgPosition.y > 0 ? 1-Math.abs(this.options.imgPosition.y) : Math.abs(this.options.imgPosition.y)) * win.height + this.options.imgPosition.y * win.height/2),
			z = gridImg.offsetWidth/this.originalImg.offsetWidth;

		this.originalImg.style.WebkitTransform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale3d(' + z + ', ' + z + ', 1)';
		this.originalImg.style.transform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale3d(' + z + ', ' + z + ', 1)';	
		
		var original = this.originalImg;
		onEndTransition(original, function() {
			if (original !== self.originalImg) return;
			classie.remove(gridItem, 'grid__item--current');
			original.style.opacity = 0;
			onEndTransition(original, function() {
				if (original === self.originalImg) self._resetPreview();
			});
		});
	};

	/**
	 * gets the window sizes
	 */
	GridFx.prototype._getWinSize = function() {
		return {
			width: document.documentElement.clientWidth,
			height: window.innerHeight
		};
	};

	window.GridFx = GridFx;

})(window);