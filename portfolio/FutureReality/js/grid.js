var Grid = (function() {

	var $grid = $( '#og-grid' ),
		$items = $grid.children( 'li' ),
		preview,
		settings = { speed: 180 };

	function duration() {
		return window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches ? 0 : settings.speed;
	}

	function init( config ) {
		$.extend( settings, config );
		initItemsEvents( $items );
		$( window ).on( 'popstate', restoreProject );
		restoreProject();
	}

	function addItems( $newitems ) {
		$items = $items.add( $newitems );
		initItemsEvents( $newitems );
	}

	function initItemsEvents( $items ) {
		$items.children( 'a' ).on( 'click', function( event ) {
			if( !window.HTMLDialogElement || event.isDefaultPrevented() || event.metaKey || event.ctrlKey ||
				event.shiftKey || event.altKey || event.button > 0 ) return;

			event.preventDefault();
			var state = Object.assign( {}, history.state ),
				project = this.getAttribute( 'href' );

			if( state.project === project ) return closeProject();

			// One extra history entry per open preview, even when switching cards.
			var method = state.project ? 'replaceState' : 'pushState';
			state.project = project;
			history[method]( state, '' );
			restoreProject();
		} );
	}

	function closeProject() {
		if( history.state && history.state.project ) history.back();
	}

	function restoreProject() {
		var state = history.state || {},
			$item = $items.filter( function() {
				return $( this ).children( 'a' ).attr( 'href' ) === state.project;
			} ).first();

		if( state.project && $item.length ) {
			if( !preview ) preview = new Preview();
			preview.update( $item );
			preview.open();
		} else if( preview ) {
			preview.$previewEl[0].close();
			preview.$previewEl.remove();
			document.body.classList.remove( 'project-open' );
			preview.$item.children( 'a' )[0].focus( {preventScroll: true} );
			preview = null;
		}
	}

	function Preview() {
		this.create();
	}

	Preview.prototype = {
		create : function() {
			// create Preview structure:
			this.$title = $( '<h3 id="project-title"></h3>' );
			this.$date = $( '<time class="og-date"></time>' );
			this.$description = $( '<p></p>' );
			this.$href = $( '<a></a>' );
			this.$permalink = $( '<a class="og-permalink">Project details</a>' );
			this.$details = $( '<div class="og-details"></div>' ).append( this.$title, this.$date, this.$href, this.$permalink, this.$description );
			this.$loading = $( '<div class="og-loading"></div>' );
			this.$fullimage = $( '<div class="og-fullimg"></div>' ).append( this.$loading );
			this.$closePreview = $( '<button type="button" aria-label="Close project" class="og-close"></button>' ).on( 'click', closeProject );
			this.$previewInner = $( '<div class="og-expander-inner"></div>' ).append( this.$closePreview, this.$fullimage, this.$details );
			this.$previewEl = $( '<dialog id="og-expander" aria-labelledby="project-title"></dialog>' )
				.append( this.$previewInner ).appendTo( document.body )
				.on( 'cancel', function( event ) {
					event.preventDefault();
					closeProject();
				} );
		},
		update : function( $item ) {
			this.$item = $item;
			// update preview´s content
			var $itemEl = this.$item.children( 'a' ),
				eldata = {
					href : $itemEl.attr( 'href' ),
					website : $itemEl.attr( 'data-website' ),
					largesrc : $itemEl.data( 'largesrc' ),
					title : $itemEl.data( 'title' ),
					year : $itemEl.attr( 'data-year' ),
					season : $itemEl.attr( 'data-season' ),
					description : $itemEl.data( 'description' )
				};

			this.$title.text( eldata.title );
			this.$date.attr( 'datetime', eldata.year || null )
				.text( eldata.season ? eldata.season + ' ' + eldata.year : eldata.year || '' )
				.toggle( !!eldata.year );
			this.$description.html( eldata.description );
			this.$details.scrollTop( 0 );
			this.$href.attr( 'href', eldata.website || eldata.href )
				.text( eldata.website || !this.$item.hasClass( 'project__card' ) ? 'Visit website' : 'Project details' );
			this.$permalink.attr( 'href', eldata.href ).toggle( !!eldata.website );

			// An old request must not overwrite a newer project or leave a
			// spinner behind when the large image is missing.
			if( this.$largeImg ) this.$largeImg.off().remove();
			var self = this;
			this.$loading.show();
			this.$largeImg = $( '<img/>' ).hide().attr( 'alt', eldata.title )
				.one( 'load', function() {
					self.$loading.hide();
					$( this ).fadeIn( duration() );
				} )
				.on( 'error', function() {
					var fallback = $itemEl.find( 'img' ).attr( 'src' );
					if( fallback && this.getAttribute( 'src' ) !== fallback ) {
						this.src = fallback;
					} else {
						self.$loading.hide();
					}
				} )
				.appendTo( this.$fullimage ).attr( 'src', eldata.largesrc );
		},
		open : function() {
			document.body.classList.add( 'project-open' );
			if( !this.$previewEl[0].open ) this.$previewEl[0].showModal();
		}
	};

	return {
		init : init,
		addItems : addItems
	};

})();
